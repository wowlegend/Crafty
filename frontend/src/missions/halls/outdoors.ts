// outdoors.ts — what the masons lay under the open sky: the same stone, darker, since the sun burns white stone out, and the ivy that has got into it.
import { lookOf, mix } from './carving.ts';
import { Mason, dice, dim, type Face, type P3 } from './mason.ts';

/** How much darker stone is laid out of doors. */
export const DAY = 0.72;

/** What `make` lays, as dark as things are laid out of doors. */
export function outdoors(m: Mason, make: (of: Mason) => void) {
  const of = new Mason();
  make(of);
  for (const [stuff, h] of of.heaps) {
    // Its glass is lit from within: by day hardly more than the stone about it, by night a row of small dawns.
    const to = m.heap(stuff), base = to.p.length / 3, k = stuff === 'glass' ? [0.5, 0.42, 0.34] : stuff === 'bronze' ? [0.9, 0.9, 0.9] : [DAY * 1.07, DAY, DAY * 0.9];
    for (const v of h.p) to.p.push(v); for (const v of h.n) to.n.push(v); h.c.forEach((v, q) => to.c.push(v * k[q % 3])); for (const v of h.i) to.i.push(v + base);
  }
}

/** Ivy, from the ground up a wall or down it from an edge. */
export function ivy(m: Mason, face: Face, s: number, t: number, long: number, up: boolean, seed: number) {
  const out = lookOf(face), n = Math.round(long * 6);
  for (let b = 0; b < 3; b++) for (let k = 0; k < n; k++) {
    const q = k / n, d = (a: number) => dice(seed, b, k, a), at = s + Math.sin(q * 3.1 + b * 2.1 + seed) * 0.5 * q * long * 0.4 + (d(1) - 0.5) * (0.35 + 0.5 * (1 - q)), h = t + (up ? 1 : -1) * q * long * (1 - b * 0.22) + (d(2) - 0.5) * 0.3, r = 0.16 + 0.14 * d(3), a = (d(4) - 0.5) * 2.4;
    const p = (u: number, v: number, o: number): P3 => face(at + (u * Math.cos(a) - v * Math.sin(a)) * r, h - (u * Math.sin(a) + v * Math.cos(a)) * r, 0.06 + 0.12 * d(5) + o * r), tone = dim(mix([0.1, 0.3, 0.05], [0.34, 0.56, 0.09], d(6)), 0.75 + 0.4 * d(7));
    m.flat('green', [p(0, -0.9, 0), p(-0.8, -0.1, 0.1), p(0, 1.1, 0.35)], out, dim(tone, 0.85)); m.flat('green', [p(0, -0.9, 0), p(0, 1.1, 0.35), p(0.8, -0.1, 0.1)], out, tone);
  }
}
