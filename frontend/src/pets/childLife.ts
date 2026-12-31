// childLife.ts: Tansy of the family's house, seven, and what her day is: she fights the barrel by the forge, runs after the hens, squats down to the
// cat and looks out for you by the gate; by the clock of the world, so friends find her at the same thing. Come near and she comes along, and does
// with her rail what you do with your sword. She goes in at dusk and whenever there is a fight. A plain record moved each frame, no mob: nothing
// hunts her and no blade meets her.
import type { Flat } from '../types/place.ts';
import { nearestRoom, wayBetween } from '../world/villageGround.ts';

export type ChildMove = 'slash' | 'backhand' | 'leap' | 'talk';
export interface Child {
  readonly isNPC: true;
  /** Out of doors, and so there to be seen. */
  out: boolean;
  x: number; y: number; z: number;
  /** Her pace, metres a second, and the way her body is to face. */
  v: number; toward: number;
  /** Read by her body (render/folk.ts): somebody is with her; she squats; a move and since when; until when she is saying something. */
  met: boolean; doing: 'sit' | undefined; plays: ChildMove | null; playsFrom: number; speaksUntil: number;
  way: Flat[]; goal: Flat | null;
  /** Seconds until her feet are free of what she does. */
  busy: number;
  /** Whom she goes along with, for how long yet, and how long she has things of her own to do after. */
  with: number | string | null; stays: number; own: number;
  /** What she has seen done and will do next, and in how long. */
  next: ChildMove | null; after: number; swings: number;
}
export const makeChild = (): Child => ({ isNPC: true, out: false, x: 0, y: NaN, z: 0, v: 0, toward: 0, met: false, doing: undefined, plays: null, playsFrom: 0, speaksUntil: 0, way: [], goal: null, busy: 0,
  with: null, stays: 0, own: 0, next: null, after: 0, swings: 0 });

/** Her own door: on its step, looking out. */
export const DOOR: Flat & { yaw: number } = { x: 9.35, z: 2.3, yaw: -1.6 };
/** The barrel by the forge, which has it coming. @internal */
export const BARREL: Flat = { x: 10.1, z: -3.2 };
const GATE: Flat = { x: 1.9, z: 9.6 };

export type Deed = 'drill' | 'chase' | 'cat' | 'look';
/** Her day, deed by deed, and for how long, seconds, the way there in it. @internal */
export const CHILD_DAY: readonly (readonly [Deed, number])[] = [['drill', 34], ['chase', 17], ['cat', 32], ['look', 20], ['chase', 15], ['drill', 26], ['cat', 24], ['look', 16]];
const ROUND = CHILD_DAY.reduce((s, [, t]) => s + t, 0);
/** What she is at, `t` seconds on the world's clock. @internal */
export function deedAt(t: number): Deed {
  let at = ((t % ROUND) + ROUND) % ROUND;
  for (const [deed, long] of CHILD_DAY) { if (at < long) return deed; at -= long; }
  return 'drill';
}

export interface Around extends Flat { id: number | string; alive?: boolean }
export interface ChildNow {
  /** The world's clock as the leader has it, seconds; this page's own, ms; and the step, seconds. */
  t: number; wnow: number; dt: number;
  /** She has to be indoors: it is night, or there is a fight. And whether somebody would see her come or go. */
  indoors: boolean; watched: boolean;
  people: readonly Around[];
  hens: readonly Flat[]; cat: Flat | null;
  /** Hears her rail on the barrel. */
  heard?: () => void;
}

const WALK = 1.15, RUN = 3.3;
const NEAR_M = 3.6, LOSES_M = 9, BESIDE_M = 2.1;
const STAYS_S = 45, OWN_S = 40;
/** How long each of her moves has her feet, seconds. */
const TAKES: Readonly<Record<ChildMove, number>> = { slash: 0.95, backhand: 0.95, leap: 1.75, talk: 0 };
const RISE_S = 0.6, DRILL_S = 1.7;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const off = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);

function does(c: Child, move: ChildMove, wnow: number) {
  c.plays = move;
  c.playsFrom = wnow;
  c.busy = TAKES[move];
}

/** She has seen a blow, or a leap, of whoever she is with: she has a go at it too. */
export function sees(c: Child, what: 'blow' | 'leap') {
  if (!c.out || c.with === null || c.next) return;
  c.next = what === 'leap' ? 'leap' : c.swings++ % 2 ? 'backhand' : 'slash';
  c.after = 0.38;
}

interface Wish { at: Flat; yaw: number | null; run?: boolean; sits?: boolean; drills?: boolean }
function wishOf(c: Child, n: ChildNow): Wish {
  const deed = deedAt(n.t);
  if (deed === 'chase' && n.hens.length) {
    const hen = n.hens.reduce((a, b) => (off(b, c) < off(a, c) ? b : a));
    return { at: hen, yaw: null, run: true };
  }
  if (deed === 'cat' && n.cat) {
    const dx = c.x - n.cat.x, dz = c.z - n.cat.z, d = Math.hypot(dx, dz) || 1, yaw = Math.atan2(-dx, -dz);
    if (d < 1.15) return { at: c, yaw, sits: true };
    return { at: { x: n.cat.x + (dx / d) * 0.8, z: n.cat.z + (dz / d) * 0.8 }, yaw, sits: true, run: d > 5 };
  }
  if (deed === 'look') return { at: GATE, yaw: 0.2 };
  return { at: { x: BARREL.x - 0.55, z: BARREL.z + 0.72 }, yaw: Math.atan2(0.55, -0.72), drills: true };
}

/** Whom she goes along with this frame. */
function company(c: Child, n: ChildNow): Around | null {
  c.own = Math.max(0, c.own - n.dt);
  let p = c.with === null ? null : n.people.find((q) => q.id === c.with && q.alive !== false) ?? null;
  if (p) {
    c.stays -= n.dt;
    if (off(p, c) > LOSES_M || Math.hypot(p.x, p.z) > 17 || (c.stays <= 0 && c.busy <= 0)) { c.own = c.stays <= 0 ? OWN_S : 4; p = null; }
  } else if (c.own === 0) {
    let best = NEAR_M;
    for (const q of n.people) if (q.alive !== false && off(q, c) < best) { best = off(q, c); p = q; }
    if (p) c.stays = STAYS_S;
  }
  c.with = p?.id ?? null;
  if (!p) c.next = null;
  return p;
}

/** One frame of her. `dt` in world seconds, above 0. */
export function stepChild(c: Child, n: ChildNow): void {
  const { dt } = n;
  if (!(dt > 0)) return;
  if (!c.out) {
    if (n.indoors || n.watched) return;
    Object.assign(c, { ...nearestRoom(DOOR.x, DOOR.z), y: NaN, out: true, v: 0, toward: DOOR.yaw, way: [], goal: null, busy: 0.6, doing: undefined, plays: null, with: null, next: null, own: 0 });
  }
  c.busy = Math.max(0, c.busy - dt);
  const p = n.indoors ? null : company(c, n);
  let wish: Wish;
  if (n.indoors) {
    wish = { at: DOOR, yaw: DOOR.yaw + Math.PI, run: true };
    if (off(c, DOOR) < 0.7 && !n.watched) { c.out = false; c.met = false; c.with = null; return; }
  } else if (p) {
    const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1, squats = c.doing === 'sit' && c.stays > STAYS_S - 6;
    // She stops where she is once she is beside them, and stays down by the cat for a moment.
    wish = { at: d < BESIDE_M + 0.6 || squats ? c : { x: p.x + (dx / d) * BESIDE_M, z: p.z + (dz / d) * BESIDE_M }, yaw: Math.atan2(-dx, -dz), run: d > 4, sits: squats };
  } else wish = wishOf(c, n);
  c.met = !!p;

  if (!c.goal || off(wish.at, c.goal) > 0.35) {
    c.goal = { x: wish.at.x, z: wish.at.z };
    c.way = off(c, wish.at) > 0.35 ? wayBetween(c, wish.at) : [];
  }
  if (c.way.length && c.doing === 'sit') { c.doing = undefined; c.busy = RISE_S; }
  let want = 0, face = wish.yaw;
  if (c.way.length) {
    if (off(c, c.way[0]) < 0.14) c.way.shift();
    const to = c.way[0];
    if (to) {
      const left = off(c, to);
      face = Math.atan2(to.x - c.x, to.z - c.z);
      const turn = Math.abs(wrap(face - c.toward)), last = c.way.length === 1 ? left : Infinity;
      if (c.busy === 0) want = Math.min((wish.run ? RUN : WALK) * (1 - 0.4 * Math.min(1, turn)), 0.2 + last * 2.4);
      const step = Math.min(left, c.v * dt);
      c.x += ((to.x - c.x) / (left || 1)) * step;
      c.z += ((to.z - c.z) / (left || 1)) * step;
    }
  }
  c.v = c.way.length ? c.v + Math.max(-9 * dt, Math.min(6 * dt, want - c.v)) : 0;
  if (face !== null) c.toward += Math.max(-7 * dt, Math.min(7 * dt, wrap(face - c.toward)));
  if (c.way.length || c.busy > 0) return;

  c.doing = wish.sits ? 'sit' : undefined;
  if (c.next) {
    c.after -= dt;
    if (c.after <= 0) { does(c, c.next, n.wnow); c.next = null; }
  } else if (wish.drills && Math.floor(n.t / DRILL_S) !== Math.floor((n.t - dt) / DRILL_S)) {
    // By the clock: every fifth is won, and that is worth a leap.
    const k = Math.floor(n.t / DRILL_S) % 6;
    if (k === 5) return;
    does(c, k === 4 ? 'leap' : k % 2 ? 'backhand' : 'slash', n.wnow);
    if (k < 4) n.heard?.();
  }
}
