// gyreWay.ts: a storm that walks (gyre.ts): where one goes, how wide it is at a height, and how it whirls along whoever steps into its wall: from
// outside round and up and down into its still eye, and out of the eye round and up and far away. Pure: worked out from the world's seed, the
// day, the clock and the land, so every friend sees the same one.
import type { Flat, Point } from '../../types/place.ts';

export interface Gyre { key: string; /** What it is made of. */ kind: 'sand' | 'snow'; /** The middle of the round it walks, and where on it it was at 0. */ x: number; z: number; turn: number }
/** What the land says of a place: what a storm there would be made of, or null where none can walk. `middle` asks for the middle of a round, clear of what stands there. */
export type Country = (x: number, z: number, middle?: boolean) => Gyre['kind'] | null;

/** How high it stands, metres; its still eye; the middle of its wall, and where that ends, on the ground. */
export const HIGH = 170, EYE = 15, WALL = 24, EDGE = 36;
/** The round it walks, metres, and how fast, m/s. */
export const ROUND = 60, PACE = 1.3;
/** One storm at most to a square this wide, metres; home's own stands between these two off. */
const CELL_M = 1300, HOME_M = [300, 1100] as const, TRIES = 14, HOME_TRIES = 90;
/** From when to when on a day one stands, shares of a day, and how long it takes to rise and to fall. */
const FROM = 0.03, UNTIL = 0.93, EASE = 0.02;

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
function dice(seed: number, day: number, i: number, j: number) {
  let h = (seed ^ Math.imul(day + 11, 0x9e3779b1) ^ Math.imul(i, 0x27d4eb2f) ^ Math.imul(j, 0x165667b1)) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; h = (h ^ (h >>> 15)) >>> 0; return h / 4294967296; };
}
/** How tall the storms stand at `f`, a share of the day: 0 to 1. */
export const stands = (f: number) => smooth((f - FROM) / EASE) * smooth((UNTIL - f) / EASE);
/** How much wider than on the ground it is at `h`, 0 at its foot to 1 at its head. */
export const widens = (h: number) => 1 - 0.28 * Math.sin(Math.PI * Math.min(1, h * 1.6)) * (1 - h) + 1.5 * h ** 1.7;

/** Where its middle is at `t` seconds of the world's clock. */
export function walks(q: Gyre, t: number, out: Flat = { x: 0, z: 0 }): Flat {
  const a = q.turn + (t * PACE) / ROUND;
  out.x = q.x + Math.cos(a) * ROUND; out.z = q.z + Math.sin(a) * ROUND;
  return out;
}

/** The storms of a day about a place. Asking the land is slow where nobody has been, so this stops after every try, and whoever calls goes on as they
 *  have time. */
export function* gyresNear(seed: number, day: number, home: Flat, at: Flat, reach: number, country: Country): Generator<undefined, Gyre[], undefined> {
  function* find(key: string, roll: () => number, tries: number, place: () => Flat): Generator<undefined, Gyre | null, undefined> {
    for (let i = 0; i < tries; i++) {
      yield;
      const p = place(), kind = country(p.x, p.z, true);
      if (!kind || Math.hypot(p.x - home.x, p.z - home.z) < HOME_M[0]) continue;
      let own = 0; // a corner of its round may be somebody else's land
      for (let k = 0; k < 8 && own + 8 - k >= 6; k++) if (country(p.x + Math.cos(k * 0.785) * ROUND, p.z + Math.sin(k * 0.785) * ROUND) === kind) own++;
      if (own >= 6) return { key, kind, x: p.x, z: p.z, turn: roll() * 6.283 };
    }
    return null;
  }
  const out: Gyre[] = [], keep = (q: Gyre | null) => { if (q && Math.hypot(q.x - at.x, q.z - at.z) < reach) out.push(q); };
  if (Math.hypot(home.x - at.x, home.z - at.z) < reach + HOME_M[1]) {
    const roll = dice(seed, day, 0x9e1, 7);
    keep(yield* find(`${day}:home`, roll, HOME_TRIES, () => { const a = roll() * 6.283, r = HOME_M[0] + (HOME_M[1] - HOME_M[0]) * roll(); return { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r }; }));
  }
  const cell = (v: number) => Math.floor(v / CELL_M);
  for (let i = cell(at.x - reach); i <= cell(at.x + reach); i++) for (let j = cell(at.z - reach); j <= cell(at.z + reach); j++) {
    const mid = { x: (i + 0.5) * CELL_M, z: (j + 0.5) * CELL_M };
    if (Math.hypot(mid.x - home.x, mid.z - home.z) < HOME_M[1] + 500 || Math.hypot(mid.x - at.x, mid.z - at.z) > reach + CELL_M * 0.4) continue;
    const roll = dice(seed, day, i, j);
    keep(yield* find(`${day}:${i}:${j}`, roll, TRIES, () => ({ x: mid.x + (roll() - 0.5) * CELL_M * 0.7, z: mid.z + (roll() - 0.5) * CELL_M * 0.7 })));
  }
  return out;
}

/** A whirl: when it began, whether it goes in or out, and from where round the middle. */
export interface Whirl { since: number; way: 'in' | 'out'; angle: number; off: number; y: number }
export const WHIRL_S = { in: 6.5, out: 6 } as const;
/** From this far under the ground on, metres, a storm walks by overhead: whoever is in a cave is left alone. */
export const UNDER = -4;
/** Whether the wall takes whoever is `off` metres from the middle and `up` over the ground where they are. */
export const catches = (off: number, up: number): Whirl['way'] | null => (up > 28 || up < UNDER || off < EYE + 2.5 || off > EDGE - 4 ? null : off < WALL - 3 ? 'out' : 'in');

/** Where the whirl has somebody `s` seconds into it, `mid` where the storm is by then and `floor` the ground there. */
export function whirled(w: Whirl, s: number, mid: Flat, ground: (x: number, z: number) => number, out: Point = { x: 0, y: 0, z: 0 }): Point {
  const k = Math.min(1, Math.max(0, s / WHIRL_S[w.way])), round = w.angle + (w.way === 'in' ? 6.6 * k : 5.2 * k * (1.5 - 0.5 * k));
  const off = w.way === 'in' ? w.off + (WALL + 1 - w.off) * smooth(k / 0.3) - (WALL - 2.5) * smooth((k - 0.55) / 0.45) : w.off + (WALL + 3 - w.off) * smooth(k / 0.35) + 42 * smooth((k - 0.6) / 0.8);
  out.x = mid.x + Math.cos(round) * off; out.z = mid.z + Math.sin(round) * off;
  const rise = w.way === 'in' ? 21 * smooth(k / 0.6) * (1 - smooth((k - 0.62) / 0.38)) + 1.2 : 46 * smooth(k / 0.95) + 1.2, floor = ground(out.x, out.z);
  out.y = Math.max(floor + 1.2, (w.y + (floor - w.y) * smooth(k)) + rise);
  return out;
}
const _a: Point = { x: 0, y: 0, z: 0 }, _b: Point = { x: 0, y: 0, z: 0 }, _m: Flat = { x: 0, z: 0 };
const FASTEST = 42;
/** How the whirl carries somebody at `p` at `t` seconds of the clock, m/s. */
export function drives(q: Gyre, w: Whirl, t: number, p: Readonly<Point>, ground: (x: number, z: number) => number, out: Point): Point {
  const s = t - w.since, a = whirled(w, s, walks(q, t, _m), ground, _a), b = whirled(w, s + 0.15, walks(q, t + 0.15, _m), ground, _b);
  out.x = (b.x - a.x) / 0.15 + (a.x - p.x) * 2.2; out.y = (b.y - a.y) / 0.15 + (a.y - p.y) * 2.2; out.z = (b.z - a.z) / 0.15 + (a.z - p.z) * 2.2;
  const v = Math.hypot(out.x, out.y, out.z);
  if (v > FASTEST) { const k = FASTEST / v; out.x *= k; out.y *= k; out.z *= k; }
  return out;
}
/** How far from where the whirl has them somebody is, metres. */
export function lost(q: Gyre, w: Whirl, t: number, p: Readonly<Point>, ground: (x: number, z: number) => number): number {
  const a = whirled(w, t - w.since, walks(q, t, _m), ground, _a);
  return Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z);
}
