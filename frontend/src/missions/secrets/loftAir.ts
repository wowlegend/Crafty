// loftAir.ts: a hill that hangs in the air (loft.ts): where things stand on it, and what the air about it does with a body. Pure.
import type { Point } from '../../types/place.ts';
import type { Statue } from './statues.ts';

/** By scripts/art/build-landmark.py `loft`: how high its turf lies, how wide the well through it is, how far out its rock goes, metres. */
export const LOFT = Object.freeze({ top: 40, well: 5.2, out: 21 });
/** How far off its grass is drawn, metres. */
const GRASS_M = 75;
/** Whether an eye at `p` sees any of what grows on it: near enough, and not from the ground beneath, where the rock's edge hides the turf, a mound of three
 *  metres. Who rides up the well sees the blades round its rim before they are through. */
export function seesTurf(s: Statue, p: Readonly<Point>): boolean {
  const flat = Math.hypot(p.x - s.x, p.z - s.z), under = s.y + LOFT.top - p.y;
  return Math.hypot(flat, under) < GRASS_M && under < Math.max(14, (flat - LOFT.out) * 0.6);
}
/** What its keepers left, on their round stone at the back, in the statue's frame. */
export const LEFT = Object.freeze({ x: 0, up: 41.2, z: -12.2 });
/** The well's lift: m/s, and how far over the turf it holds a body up. */
const CLIMB = 9.5, OVER = 3.2;
/** How fast a body comes down anywhere about it, m/s, and how far out from its rock that holds. */
const SOFT = 6.5, SOFT_OUT = 14;

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** How fast the well carries a body at `p` up, m/s, and 0 outside it. It lets nobody go before they are over the turf. */
export function carries(s: Statue, p: Readonly<Point>): number {
  const d = Math.hypot(p.x - s.x, p.z - s.z), h = p.y - s.y, r = LOFT.well * (h > LOFT.top - 3 ? 1.15 : 1);
  if (d >= r || h < -3 || h > LOFT.top + OVER + 4) return 0;
  // Held up over the turf it bobs a little; a floor of a breath a second below, so the way is always up.
  return Math.max(-1.5, Math.min(CLIMB, (LOFT.top + OVER - h) * 1.6)) * smooth((r - d) / 0.8) || 0.01;
}
/** The fastest a body falls at `p`, m/s. */
export function softAt(s: Statue, p: Readonly<Point>): number {
  return Math.hypot(p.x - s.x, p.z - s.z) < LOFT.out + SOFT_OUT && p.y - s.y < LOFT.top + 40 ? SOFT : Infinity;
}
