// seededRandom.ts: keyed [0, 1) streams. One key gives one repeatable sequence, and distinct keys give independent ones.

import { seeded } from '../utils/maths.ts';

const BASE_SEED = 0x9e3779b9; // golden-ratio constant, fixed across all runs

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

export function makeSeededRandom(key: string | number): () => number {
  return seeded(hashKey(String(key)));
}
