// shape.ts: the islands of the Lantern Road as numbers: where each hangs, how far its rock reaches along a bearing, how high its ground is and how deep
// its root. The floor that monsters walk on (run.ts stepsAt), the ground under the player and the picture (scene.tsx) are read from the same ones. Pure.
import { roll, seeded, smoothstep } from '../../utils/maths.ts';
import type { Flat, Point } from '../../types/place.ts';
import { LAST, type Isle } from './rules.ts';

/** The middle of an island's fighting ground is flat this far out, and its rock reaches about this far. */
export const FLAT_M = 15, REACH_M = 21;
/** One island is this far from the next, each a little higher, and two that wait side by side stand this far apart. */
const APART_M = 66, HIGHER_M = 7, ASIDE_M = 33;

/** Where island `side` of step `at` hangs in the road's own frame: it runs out from the village along -z. */
export function placeOf(day: number, at: number, side: number, two: boolean) {
  const roll2 = seeded(day * 31 + at * 7 + side), a = (roll2(), roll2()), b = roll2();
  return { x: (two ? (side ? 1 : -1) * ASIDE_M : 0) + (a - 0.5) * 12, h: at * HIGHER_M + (b - 0.5) * 6, z: -at * APART_M };
}

/** How far the rock reaches along the bearing `a`. */
export function edgeOf({ seed }: Pick<Isle, 'seed'>, a: number): number {
  const p = seed % 97;
  return REACH_M + 1.7 * Math.sin(2 * a + p) + 1.2 * Math.sin(3 * a + p * 1.7) + 0.7 * Math.sin(5 * a + p * 2.3) + 0.4 * Math.sin(9 * a + p);
}
/** The height of the ground at a place in an island's own frame, or null past its edge. */
export function groundAt(isle: Pick<Isle, 'seed'>, x: number, z: number): number | null {
  const r = Math.hypot(x, z), R = edgeOf(isle, Math.atan2(x, z));
  if (r > R) return null;
  const p = isle.seed % 89, swell = 0.55 * Math.sin(x * 0.31 + p) * Math.sin(z * 0.27 + p * 1.3) + 0.25 * Math.sin(x * 0.7 - z * 0.5 + p);
  // Level where it is fought on; it swells toward its edge and bows down at the brim.
  return smoothstep(FLAT_M - 4, FLAT_M + 3, r) * (0.5 + swell) - 0.7 * smoothstep(R - 1.6, R, r);
}
/** How far down its root hangs under a place, metres under its level ground. */
export function rootAt(isle: Pick<Isle, 'seed'>, x: number, z: number): number {
  const r = Math.hypot(x, z), R = edgeOf(isle, Math.atan2(x, z)), k = Math.max(0, 1 - r / R), p = isle.seed;
  let deep = 2.2 + 15 * k ** 0.85;
  for (let i = 0; i < 7; i++) {
    const a = roll(p, i) * Math.PI * 2, d = roll(p, i + 20) * REACH_M * 0.62, w = 3 + 4.5 * roll(p, i + 40), long = 12 + 15 * roll(p, i + 60) * (1 - d / REACH_M);
    const off = Math.hypot(x - Math.sin(a) * d, z - Math.cos(a) * d) / w;
    if (off < 1.6) deep = Math.max(deep, long - (long - 3) * (off / 1.6) ** 0.7);
  }
  return deep;
}
/** Where on an island a player is set down, where the lantern is that its trial lights, and where the ways on wait: toward home, in the middle of its far half, and at its far edge. */
export const LANDS_AT = Object.freeze({ x: 0, z: 14 }), LAMP_AT = Object.freeze({ x: 0, z: -17.2 });
export const wayAt = (side: number, two: boolean) => ({ x: two ? (side ? 1 : -1) * 6.4 : 0, z: two ? -14.2 : -14.6 });
/** The stones that sing, from the lowest to the highest in a bow before whoever lands, so that a phone held upright has all of them in its picture. (Round the middle, two of
 *  the four sang behind the player's back.) */
export const singerAt = (i: number, n: number) => { const a = (i - (n - 1) / 2) * 0.29; return { x: LANDS_AT.x + Math.sin(a) * 11, z: LANDS_AT.z - Math.cos(a) * 11 }; };
export const isLast = (at: number) => at === LAST;

/** Over the trees of every island, and this far past the middle of the first before it goes down, metres. */
const ABOVE_M = 13, PAST_M = 27;
export interface Homeward { readonly high: number; /** The part of the ride at which it goes down. */ readonly falls: number }
const over = (k: number) => smoothstep(0, 0.88, k);
/** How the lantern goes home from `from` to `to`: up, over every island that hangs between, and down beyond the `first` of them. (It went the straight way once, down through the island
 *  it hung over and the rock of the next, and all that while the player saw nothing.) */
export function homeward(from: Point, to: Point, first: Flat): Homeward {
  const x = to.x - from.x, z = to.z - from.z, far = Math.hypot(x, z) || 1, clear = Math.min(0.995, (((first.x - from.x) * x + (first.z - from.z) * z) / far + PAST_M) / far);
  let lo = 0.12, hi = 0.88;
  for (let i = 0; i < 20; i++) { const k = (lo + hi) / 2; if (over(k) < clear) lo = k; else hi = k; }
  return { high: Math.max(from.y, to.y) + ABOVE_M, falls: hi };
}
/** How it goes on from the last island of one road to the first of the next: up, over all of them, and down there. */
export const onward = (from: Point, to: Point): Homeward => ({ high: Math.max(from.y, to.y) + ABOVE_M, falls: 0.8 });
export function homewardAt(from: Point, to: Point, { high, falls }: Homeward, k: number): Point {
  const e = over(k), up = smoothstep(0, 0.12, k), down = smoothstep(falls, 1, k);
  return { x: from.x + (to.x - from.x) * e, y: from.y + (high - from.y) * up + (to.y - high) * down, z: from.z + (to.z - from.z) * e };
}
