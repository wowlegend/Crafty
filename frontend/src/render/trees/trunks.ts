// The feet of trees and a palm's ringed trunk, both seen from close by (growTree.ts).
import type { Tree } from './growTree.ts';
import { TAU, along, lerp, mix3, ringed, times, type V3 } from './treeMaths.ts';

/** The roots at the foot of a middling tree, seen only from close by: each comes out of the trunk as a low ridge and runs into the ground. `thick` is the trunk's radius down there. */
export function roots(t: Tree, line: readonly V3[], thick: number, n = 5) {
  const { r } = t;
  if (t.level === 0) ringed(r, n, r() * TAU, (a, i) => {
    const R = thick * (2.2 + r() * 1.1), h = thick * (1.7 + r() * 1.3), s = (i % 2 ? 1 : -1) * 0.3, w = thick * (0.4 + r() * 0.16), on = (d: number, y: number, turn = 0): V3 => { // the trunk may lean
      const k = Math.max(1, line.findIndex((p) => p[1]! > y)), c = mix3(line[k - 1]!, line[k]!, (y - line[k - 1]![1]!) / (line[k]![1]! - line[k - 1]![1]!)); return [c[0]! + Math.cos(a + turn) * d, y, c[2]! + Math.sin(a + turn) * d]; };
    t.tube([on(thick * 0.42, h * 1.6), on(thick * 0.76, h * 0.9), on(thick * 1.28, h * 0.32), on(R * 0.74, 0, s * 0.5), on(R, -0.26, s), on(R * 1.3, -0.95, s * 1.3)], (u) => w * (u < 0.3 ? lerp(0.35, 1, u / 0.3) : lerp(1, 0.3, (u - 0.3) / 0.7)), { sides: 6, rings: 8 });
  });
}

/** A palm's trunk along `line`. */
export function palmTrunk(t: Tree, line: readonly V3[], colour: V3) {
  const { level } = t;
  const girth = (u: number) => lerp(0.23, 0.13, u) + 0.16 * Math.exp(-Math.max(0, along(line, u)[1]) / 0.4);
  // Close by it is ringed where its old leaves were: each ring a lip, no two as high, dark in the nick over it.
  const scars = level ? 0 : 38, at = (i: number) => 0.22 + 0.78 * ((i >> 1) + (i & 1 ? 0.82 : 0) + (i && i < scars * 2 - 1 ? 0.22 * Math.sin((i >> 1) * 12.99) : 0)) / (scars - 0.18), last = scars * 2 - 1;
  if (level) t.tube(line, girth, { sides: 9, rings: 11 });
  else t.tube(Array.from({ length: last + 1 }, (_, i) => along(line, at(i))), (u) => { const i = Math.round(u * last); return girth(at(i)) * (i & 1 ? 0.97 : 1.1 + 0.05 * Math.sin((i >> 1) * 7.3)); },
      { sides: 10, rings: last, colour: (_p, u) => times(colour, (Math.round(u * last) & 1 ? 0.5 : 1.12) + 0.1 * Math.sin((Math.round(u * last) >> 1) * 5.1)) });
}
