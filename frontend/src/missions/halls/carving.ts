// carving.ts — what more than one of the missions' halls has carved: mouldings, frames round doors and windows, leaded glass and
// columns. Each is cut on a face (mason.ts), so it stands on any wall.
import { dice, dim, type Face, type Mason, type P3, type Stuff, type Tone } from './mason.ts';

export const mix = (a: Tone, b: Tone, k: number): Tone => { const q = Math.max(0, Math.min(1, k)); return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q]; };
export const lookOf = (face: Face): P3 => { const a = face(0, 0, 0), b = face(0, 0, 1); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
/** Corners of a shape cut across, from the wall round to the wall again. */
export type Section = readonly (readonly [out: number, up: number])[];

/** One moulding along a face from `s0` to `s1`, its foot at `h`, both its ends closed. */
export function moulding(m: Mason, stuff: Stuff, face: Face, s0: number, s1: number, h: number, section: Section, tone: Tone, long = 2.2) {
  const n = Math.max(1, Math.round((s1 - s0) / long)), mid = section.reduce((q, [, up]) => q + up / section.length, 0), ring = (s: number) => section.map(([o, up]) => face(s, h + up, o));
  for (let q = 0; q < n; q++) m.loft(stuff, [ring(s0 + ((s1 - s0) * q) / n), ring(s0 + ((s1 - s0) * (q + 1)) / n)], dim(tone, 0.95 + 0.1 * dice(s0, h, q, s1)), { inside: () => face((s0 + s1) / 2, h + mid, -0.5) });
  for (const [s, d] of [[s0, -1], [s1, 1]] as const) {
    const a = face(s, h, 0), b = face(s + d, h, 0), way: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    for (let k = 1; k < section.length; k++) m.flat(stuff, [face(s, h + section[k - 1][1], section[k - 1][0]), face(s, h + section[k][1], section[k][0]), face(s, h + section[k][1], -0.02), face(s, h + section[k - 1][1], -0.02)], way, dim(tone, 0.9));
  }
}
/** A square-headed frame round an opening from `s0` to `s1`, `top` high; its section is [out from the opening, out of the wall]. */
export function frameOn(m: Mason, stuff: Stuff, face: Face, s0: number, s1: number, top: number, section: Section, tone: Tone, foot = 0) {
  const path = [[s0, foot, -1, 0], [s0, top, -1, 1], [s1, top, 1, 1], [s1, foot, 1, 0]] as const, ring = ([s, t, a, b]: readonly [number, number, number, number]) => section.map(([o, z]) => face(s + a * o, t + b * o, z));
  const deep = section[Math.floor(section.length / 2)][0];
  for (let k = 1; k < path.length; k++) { const a = path[k - 1], b = path[k]; m.loft(stuff, [ring(a), ring(b)], dim(tone, k === 2 ? 1.03 : 0.98), { inside: () => face((a[0] + b[0]) / 2 + (k === 2 ? 0 : a[2] * deep * 0.5), (a[1] + b[1]) / 2 + (k === 2 ? deep * 0.5 : 0), -0.4) }); }
}
/** A round-headed frame on a wall: `w` wide inside and `top` high from `foot`, its section [out from the opening, out of the wall]. */
export function archOn(m: Mason, face: Face, w: number, foot: number, top: number, section: readonly (readonly [number, number])[], tone: (at: P3) => Tone, stones = 0) {
  const r = w / 2, spring = top - r, path: [number, number, number, number][] = [[-r, foot, -1, 0], ...Array.from({ length: 4 }, (_, k): [number, number, number, number] => [-r, foot + ((spring - foot) * (k + 1)) / 4, -1, 0]), ...Array.from({ length: 17 }, (_, k): [number, number, number, number] => { const a = Math.PI * (1 - k / 16); return [r * Math.cos(a), spring + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }), ...Array.from({ length: 4 }, (_, k): [number, number, number, number] => [r, spring - ((spring - foot) * (k + 1)) / 4, 1, 0])];
  const ring = ([x, y, a, b]: readonly number[]) => section.map(([o, z]) => face(x + a * o, y + b * o, z));
  for (let k = 1; k < path.length; k++) { const p = path[k], at = face(p[0], p[1], 0); m.loft('carved', [ring(path[k - 1]), ring(p)], dim(tone(at), stones && k % stones === 0 ? 0.88 : 1), { inside: () => face(p[0] * 0.98 + p[2] * section[1][0] * 0.5, p[1] + p[3] * section[1][0] * 0.5, -0.5) }); }
}
/** A round-headed window of leaded glass, `w` wide and from `foot` to `top`: what colour each piece is, by its middle and its number. */
export function leaded(m: Mason, face: Face, w: number, foot: number, top: number, seed: number, tone: (x: number, y: number, i: number, j: number) => Tone, nx = 14, ny = 11) {
  const r = w / 2, spring = top - r, out = lookOf(face);
  // Its pieces lie in rows that follow a wave.
  const at = (a: number, b: number): [number, number] => {
    const s = -r + (w * a) / nx, t = foot + ((top - foot) * b) / ny + (b > 0 && b < ny ? 0.1 * Math.sin(s * 3.1 + b * 0.8 + seed) : 0);
    return [s, Math.min(t, Math.abs(s) >= r ? spring : spring + Math.sqrt(Math.max(0, r * r - s * s)))];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], mid = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
    if (q[3][1] - q[0][1] < 0.03 && q[2][1] - q[1][1] < 0.03) continue;
    m.flat('glass', q.map(([s, t]) => face(s + (mid[0] - s) * 0.09, t + (mid[1] - t) * 0.09, 0.03)), out, dim(tone(mid[0], mid[1], i, j), 0.8 + 0.4 * dice(i, j, seed, 7)));
    m.flat('bronze', q.map(([s, t]) => face(s, t, 0.015)), out, [0.12, 0.12, 0.12]);
  }
}
