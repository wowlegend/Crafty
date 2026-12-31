// homeLife.ts: what the creatures left at home do in the village: each has a place of its own on the green and strolls about it, looks round at whoever
// comes near, and at night stands before the fire with the others and strikes what comes for it. By the leader's clock, like the hens and the cat. Pure.
import type { Flat } from '../types/place.ts';
import { RISES_S } from '../game/wildLife.ts';
import { HOME_RING, HUB_FIRE } from '../world/hubLayout.ts';
import { clearBetween, roomFor, wayBetween } from '../world/villageGround.ts';

export interface Resident {
  readonly key: string; readonly type: string;
  /** Half its width, metres. */
  readonly half: number;
  /** Its own place, and where it stands by the fire at night. */
  spot: Flat; post: Flat;
  x: number; y: number; z: number; yaw: number;
  way: Flat[]; goal: Flat | null;
  struckAt: number;
  /** It lay until then, and gets up first. */
  upAt: number;
}

const draw = (key: string, k: number, salt: number): number => {
  let h = Math.imul(salt + 1, 0x9e3779b1);
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ k, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Room for a body of this half width at `p`, all round. */
export function roomAround(p: Flat, half: number): boolean {
  if (!roomFor(p.x, p.z)) return false;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; if (!roomFor(p.x + Math.sin(a) * half, p.z + Math.cos(a) * half)) return false; }
  return true;
}

/** The square is for people, and the ring's ground is the ring's; round where a player wakes and round the road out nobody lies in the way. */
const SQUARE_M = 6.5, RING_M = 7;
const taken = (p: Flat, half: number) => Math.hypot(p.x, p.z) < SQUARE_M + half || Math.hypot(p.x - HOME_RING.x, p.z - HOME_RING.z) < RING_M + half;
const SPOTS = 160, OUT_M = 18.5, GOLDEN = 2.399963;
/** Where people stand and come from: whoever lives here is seen from one of these and not lost behind a house. */
const SEEN_FROM: readonly Flat[] = [{ x: 0.5, z: 5 }, { x: 2.5, z: 13 }, { x: -2, z: -2 }];

export interface Newcomer { key: string; type: string; half: number; /** Where it comes from, when that is in the village. */ from?: Flat | null }
/** Those of `list` in their places: who was there keeps theirs, and of those who come the great ones choose first, and stand further out. */
export function settle(list: readonly Newcomer[], was: readonly Resident[] = []): Resident[] {
  const all: Resident[] = was.filter((r) => list.some((l) => l.key === r.key));
  for (const { key, type, half, from } of list.filter((l) => !all.some((r) => r.key === l.key)).sort((a, b) => b.half - a.half)) {
    let spot: Flat = { x: 0, z: 14 }, best = -Infinity;
    for (let k = 0; k < SPOTS; k++) {
      const a = k * GOLDEN + 0.7, r = SQUARE_M + half + (OUT_M - SQUARE_M - half * 2) * Math.sqrt(k / SPOTS), p = { x: Math.sin(a) * r, z: Math.cos(a) * r };
      if (taken(p, half) || !roomAround(p, half + 0.35)) continue;
      const apart = Math.min(9, ...all.map((o) => Math.hypot(o.spot.x - p.x, o.spot.z - p.z) - o.half - half));
      const seen = SEEN_FROM.filter((s) => clearBetween(p, s)).length;
      const by = apart * 1.5 + Math.min(2, seen) * 5 + (half > 0.7 ? r * 0.3 : -Math.abs(r - 10) * 0.35);
      if (by > best) { best = by; spot = p; }
    }
    const at = from && roomFor(from.x, from.z) ? from : spot;
    all.push({ key, type, half, spot, post: spot, x: at.x, y: NaN, z: at.z, yaw: draw(key, 0, 9) * 6.28, way: [], goal: null, struckAt: -Infinity, upAt: -Infinity });
  }
  // Round the fire they look outward, the greatest in the middle of the front.
  [...all].sort((a, b) => b.half - a.half || a.key.localeCompare(b.key)).forEach((r, n) => {
    const turn = Math.PI + ((n + 1) >> 1) * (n % 2 ? 1 : -1) * ((Math.PI * 1.7) / Math.max(5, all.length)), far = 3.1 + r.half * 1.1;
    r.post = { x: HUB_FIRE.x + Math.sin(turn) * far, z: HUB_FIRE.z + Math.cos(turn) * far };
  });
  return all;
}

const SLOT_S = 21, STROLLS = 0.5, STROLL_M = 3.4, WALK_MPS = 1.05, RUN_MPS = 3.6;
/** It looks round at whoever stands this near, and stops for them. */
const MEETS_M = 3.4;
export const STRIKES_M = 2.6;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Around {
  /** The leader's clock, seconds. */
  t: number; dt: number;
  /** Monsters come for the fire tonight. */
  siege: boolean; night: boolean;
  people: readonly Flat[];
  /** What comes for the fire, within a few steps of it. */
  foes: readonly (Flat & { id: string | number })[];
  /** It would lie where it is (game/wildLife.ts). */
  rests: (r: Resident) => boolean;
}
/** One frame of `r`. The foe it stands before, if it has one in reach. */
export function stepResident(r: Resident, n: Around): (Flat & { id: string | number }) | null {
  const near = n.people.reduce<Flat | null>((b, p) => (Math.hypot(p.x - r.x, p.z - r.z) < (b ? Math.hypot(b.x - r.x, b.z - r.z) : MEETS_M + r.half) ? p : b), null);
  let to: Flat = r.goal ?? r.spot, face: number | null = null, foe: (Flat & { id: string | number }) | null = null;
  if (n.siege) {
    to = r.post;
    let far = STRIKES_M + r.half;
    for (const f of n.foes) { const d = Math.hypot(f.x - r.x, f.z - r.z); if (d < far) { far = d; foe = f; } }
    if (Math.hypot(r.x - to.x, r.z - to.z) < 0.4) face = foe ? Math.atan2(foe.x - r.x, foe.z - r.z) : Math.atan2(to.x - HUB_FIRE.x, to.z - HUB_FIRE.z);
  } else if (near) { to = r; face = Math.atan2(near.x - r.x, near.z - r.z); }
  else if (n.rests(r)) { to = r; r.upAt = n.t + RISES_S; }
  else if (n.t < r.upAt) to = r;
  else {
    const slot = Math.floor(n.t / SLOT_S + draw(r.key, 0, 1));
    if (draw(r.key, slot, 2) < STROLLS && !n.night) {
      const a = draw(r.key, slot, 3) * 6.28, d = STROLL_M * Math.sqrt(draw(r.key, slot, 4)), p = { x: r.spot.x + Math.sin(a) * d, z: r.spot.z + Math.cos(a) * d };
      to = !taken(p, 0) && roomAround(p, r.half) ? p : r.spot;
    } else to = Math.hypot(r.x - r.spot.x, r.z - r.spot.z) > STROLL_M + 0.5 ? r.spot : r;
  }
  const rush = n.siege;
  if (to === r) { r.goal = null; r.way = []; } else heads(r, to);
  goes(r, n.dt, rush ? RUN_MPS : WALK_MPS, face, rush ? 7 : 2.6);
  return foe;
}
/** It means to go to `to`, by a way round the houses. */
export function heads(r: Resident, to: Flat) {
  if (!r.goal || Math.hypot(to.x - r.goal.x, to.z - r.goal.z) > 0.25) { r.goal = { x: to.x, z: to.z }; r.way = Math.hypot(to.x - r.x, to.z - r.z) > 0.3 ? wayBetween(r, to) : []; }
}
/** A step along its way at `mps`, turning no faster than `turns` radians a second; once there it turns to `face`, unless that is null. */
export function goes(r: Resident, dt: number, mps: number, face: number | null, turns: number) {
  const next = r.way[0];
  if (next) {
    const dx = next.x - r.x, dz = next.z - r.z, left = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), off = Math.abs(wrap(yaw - r.yaw));
    const step = Math.min(left, mps * dt * Math.max(0, 1 - off / 1.6));
    if (left > 1e-4) { r.x += (dx / left) * step; r.z += (dz / left) * step; }
    if (left - step < 0.1) r.way.shift();
    face = yaw;
  }
  if (face !== null) { const off = wrap(face - r.yaw), most = turns * dt; r.yaw = wrap(r.yaw + Math.max(-most, Math.min(most, off))); }
}
