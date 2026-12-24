// maths.ts: the few lines of arithmetic that many parts of the game need.
export const TAU = Math.PI * 2;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 to 1, slow at both ends, and held there outside them. */
export const smooth = (t: number) => { const k = clamp01(t); return k * k * (3 - 2 * k); };
/** The same as `v` goes from `a` to `b`. */
export const smoothstep = (a: number, b: number, v: number) => smooth((v - a) / (b - a));
/** An angle within half a turn of 0. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** 0 to 1 by chance, the same for the same `i` and `k` at every look and on every screen. */
export const roll = (i: number, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Numbers from 0 to 1 by chance, the same ones every time for a `seed`. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** `metres` out from `from` on the ground, on the bearing (x, z) has from it. */
export function outFrom(x: number, z: number, from: { x: number; z: number }, metres: number) {
  const dx = x - from.x, dz = z - from.z, d = Math.hypot(dx, dz);
  return d > 1e-6 ? { x: from.x + (dx / d) * metres, z: from.z + (dz / d) * metres } : { x: from.x + metres, z: from.z };
}
