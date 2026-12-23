// seededRandom.ts: keyed [0, 1) streams. One key gives one repeatable sequence, and distinct keys give independent ones.
// Pure, with no game state, so the capture layer (devtest/captureMode.js) and the run's seed (game/simRandom.js) share
// it without either importing the other.

const BASE_SEED = 0x9e3779b9; // golden-ratio constant, fixed across all runs

// MurmurHash2-style string hash -> 32-bit seed (0x5bd1e995 mix constant + a murmur3-style finalizer).
// Deterministic, well-distributed across keys.
function hashKey(str: string): number {
  let h = BASE_SEED ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x5bd1e995);
    h = (h << 13) | (h >>> 19);
  }
  // finalize
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// mulberry32 PRNG: tiny, fast, good enough for visual determinism.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns a deterministic [0,1) PRNG stream bound to `key`. Each distinct key
 * yields an independent, repeatable sequence — order-independent across runs.
 */
export function makeSeededRandom(key: string | number): () => number {
  return mulberry32(hashKey(String(key)));
}
