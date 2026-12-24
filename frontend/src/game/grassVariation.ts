// grassVariation.ts: the per-cell hash that places what stands on the land (world/coverProps.ts). A function of the world (x, z) only: no RNG, no
// clock, no allocation order, so the land is the same on every run.

/**
 * A number in [0, 1) for a cell of the land, the same every time. Whole cells go through an integer mix (murmur3's): the usual sine hash is negative
 * for half the world, and the two axes have multipliers of their own, or it would repeat along a diagonal. `salt` draws another number.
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
