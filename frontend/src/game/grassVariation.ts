// grassVariation.ts — the deterministic per-cell hash the meadow (world/meadow.js) draws its clumps' placement and
// tint from. A function of the world (x, z) only: no RNG, no clock, no allocation order, so a captured frame of the
// meadow is the same on every run.

/**
 * Deterministic integer hash of a lattice cell, in [0, 1).
 *
 * Uses a 32-bit integer mix (Math.imul) plus the murmur3 finalizer rather than the usual
 * `fract(sin(dot(p,k)) * 43758.5453)`. Two reasons, both load-bearing on this input domain:
 *   - the world spans negative and positive coordinates, and the sin-hash returns a NEGATIVE value for
 *     half of them in JS (`%` keeps the dividend's sign);
 *   - `x` and `z` get different multipliers, so hash01(a,b) !== hash01(b,a). A symmetric hash is
 *     constant along a diagonal, which reads as bands across the meadow.
 *
 * `x` and `z` are whole cells; `salt` selects a channel, so two draws from one cell are not the same number.
 */
export function hash01(x: number, z: number, salt = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul((salt | 0) + 1, 0x9e3779b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
