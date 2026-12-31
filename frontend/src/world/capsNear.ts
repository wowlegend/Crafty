import type { Point } from '../types/place.ts';
import { capOf, type Cap } from './caps.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import { loadedTrees } from './loadedTrees.ts';
import { TREE_KIND, TREE_STRIDE } from './treeKinds.ts';

/** A mushroom that stands, by the foot of its stem. `shape`: caps.ts. */
export interface StandingCap extends Cap, Point { kind: 'bigcap' | 'stool'; shape: number }
let near: StandingCap[] = [], from = '', version = -1;
/** The mushrooms of the chunks round (x, z), read again (a new list) when that or the trees have moved on. */
export function capsNear(x: number, z: number): readonly StandingCap[] {
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE), key = `${cx}_${cz}`;
  if (key === from && version === loadedTrees.version) return near;
  from = key; version = loadedTrees.version; near = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const trees = loadedTrees.chunks.get(`${cx + dx}_${cz + dz}`);
    if (trees) near.push(...capsOf(trees));
  }
  return near;
}
/** The mushrooms among a chunk's trees. */
export function capsOf(trees: Float32Array): StandingCap[] {
  const out: StandingCap[] = [];
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const kind = trees[i + 3] === TREE_KIND.bigcap ? 'bigcap' : trees[i + 3] === TREE_KIND.stool ? 'stool' : null;
    if (kind) out.push({ kind, x: trees[i]!, y: trees[i + 1]!, z: trees[i + 2]!, ...capOf(kind, trees[i + 4]!) });
  }
  return out;
}
