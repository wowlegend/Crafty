// plan.js — the giant's body as numbers: the crab that sleeps as the hill in the middle of the treasure island. Pure; its
// collider (shell.js), its moves (pose.js), its rules and its model (scripts/art/giant/) are all read from here, so what a
// player stands on is what they see.
//
// Its own frame: metres, y up, +z out of its face, the origin at the middle of the shell on the level of its rim. Asleep
// that level is the sand. Angles go round from the face: 0 is +z, a quarter turn is +x, its left.

import type { V3 } from '../../game/movingGround.ts';

/** The shell's outline, outside in, as [radius, height]: a beach, a cliff, a terrace, a cliff, a terrace, a step, the crown. */
export const PROFILE: ReadonlyArray<readonly [number, number]> = [
  [27.0, -0.9], [27.2, 0.1], [26.2, 0.9], [23.2, 1.9], [21.4, 2.4],
  [20.7, 7.3], [19.8, 7.7], [16.6, 8.2], [13.6, 8.8],
  [12.9, 13.3], [12.1, 13.6], [9.6, 14.0], [7.6, 14.3],
  [7.2, 15.5], [6.4, 15.8], [3.2, 16.2], [0, 16.4],
];
/** Under the rim, outside in: the belly. */
export const BELLY: ReadonlyArray<readonly [number, number]> = [[25.6, -2.2], [19, -4.0], [10, -5.0], [0, -5.4]];
/** Wider than it is long, as crabs are. */
export const WIDE = 1.1, LONG = 0.96;
/** How high the rim stands over the sand: asleep, sat down, on its feet, and at the top of its rear. */
export const STAND = { asleep: 0, sat: 0.6, up: 9, reared: 12.5 } as const;

/** The outline's wander at angle `a`, a factor on the radius: no two sides of a hill are alike. The crown keeps its circle. */
export function wander(a: number, r: number): number {
  const k = Math.min(1, Math.max(0, (r - 6) / 8));
  return 1 + k * (0.030 * Math.sin(3 * a + 0.7) + 0.022 * Math.sin(5 * a + 2.1) + 0.012 * Math.sin(9 * a + 4.0));
}
/** The point of the outline's (r, y) at angle `a`. */
export function shellPoint(r: number, y: number, a: number, out: V3 = { x: 0, y: 0, z: 0 }): V3 {
  const w = r * wander(a, r);
  out.x = Math.sin(a) * w * WIDE; out.y = y; out.z = Math.cos(a) * w * LONG;
  return out;
}
/** How far out of the middle (x, z) is, in the outline's own radius, and its angle. */
export function shellAt(x: number, z: number): { r: number; a: number } {
  const u = x / WIDE, v = z / LONG;
  const a = Math.atan2(u, v), w = Math.hypot(u, v);
  let r = w;
  for (let i = 0; i < 3; i++) r = w / wander(a, r);
  return { r, a };
}
/** The shell's height at the outline's radius `r`, or -Infinity past the rim. */
export function heightAt(r: number): number {
  for (let i = PROFILE.length - 1; i > 0; i--) {
    const [r1, y1] = PROFILE[i]!, [r0, y0] = PROFILE[i - 1]!;
    if (r <= r0 && r >= r1) return y1 + (y0 - y1) * ((r - r1) / (r0 - r1 || 1));
  }
  return -Infinity;
}
/** The shell's top at (x, z), or -Infinity past the rim. */
export const shellTop = (x: number, z: number): number => heightAt(shellAt(x, z).r);
/** Where a thing on the shell has its foot. */
export const footOf = (s: { r: number; a: number }): V3 => shellPoint(s.r, heightAt(s.r), s.a);

const D = Math.PI / 180;
/** The vines up each cliff: the angle, the outline's points it runs between, and how wide a hand finds it, half. */
export interface Vine { a: number; from: readonly [number, number]; to: readonly [number, number]; half: number; hangs?: boolean }
export const VINES: readonly Vine[] = [
  // From the sand to the beach, hanging free off the rim while it stands.
  ...[62, 128, 180, 232, 298].map((d): Vine => ({ a: d * D, from: [27.35, -8.2], to: [27.35, 0.5], half: 1.7, hangs: true })),
  // Up the first cliff.
  ...[28, 98, 158, 212, 272, 330].map((d): Vine => ({ a: d * D, from: [21.3, 2.5], to: [20.72, 7.6], half: 1.6 })),
  // Up the second.
  ...[62, 180, 298].map((d): Vine => ({ a: d * D, from: [13.55, 8.9], to: [12.92, 13.6], half: 1.5 })),
];

/** Barnacles on the terraces: broken, one is a vent whose spout throws a player up to the next. */
export interface Spot { id: number; r: number; a: number }
export const BARNACLES: readonly Spot[] = [
  { a: 128, r: 18.2 }, { a: 232, r: 18.2 }, { a: 0, r: 18.4 }, { a: 118, r: 10.6 }, { a: 242, r: 10.6 },
].map((b, i) => ({ id: i, r: b.r, a: b.a * D }));

/** The crystals round the crown, broken one after another, and the great one in the middle that wakes last. */
export const CRYSTALS: ReadonlyArray<Spot & { h: number; wide: number }> = [
  { a: 150, r: 4.1, h: 3.4 }, { a: 270, r: 4.1, h: 3.0 }, { a: 30, r: 4.1, h: 3.2 },
].map((c, i) => ({ id: i, r: c.r, a: c.a * D, h: c.h, wide: 1.15 }));
export const HEART = { h: 5.2, wide: 1.6 } as const;

/** The legs, front to back, one side then the other: where each joins the body, where its foot likes to stand (metres out from
 *  the middle), and its two bones. The claws' shoulders and their three. */
export const LEGS = [
  { a: 66, foot: 37 }, { a: 96, foot: 38.5 }, { a: 126, foot: 37 },
].flatMap(({ a, foot }) => [1, -1].map((side) => ({ side, a: a * D * side, hip: 22.5, hipY: -2.6, foot, upper: 13, lower: 19 })));
export const ARMS = [1, -1].map((side) => ({ side, a: 34 * D * side, r: 24.5, y: -0.4, upper: 11, fore: 13, claw: 12.5 }));
export const EYES = [1, -1].map((side) => ({ side, a: 13 * D * side, r: 26.2, y: -1.2 }));
