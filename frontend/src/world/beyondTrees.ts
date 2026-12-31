// The trees just past the loaded chunks, which the near forest draws too (render/trees/forest.ts). A picture of a tree is taken to be looked at from
// sixty metres on, and a phone's chunks end at half of that: its nearest far trees were flat patches of one colour with nothing to tell a leaf by.
import { FAR_SHAPES, FAR_TREE_STRIDE, TREE_TILE, type TreeTile } from './farTrees.ts';
import { treeSeed } from './treePlanting.ts';
import { vegRandom } from './worldNoise.ts';

/** `list` holds the trees as a chunk's own come (world/loadedTrees.ts); `reach` metres from the eye the far trees ask real ones for, and `drawn` how far the near forest has them. */
export const beyondTrees = { list: new Float32Array(0), version: 0, reach: 0, drawn: 0 };
/** Whether the far woods round the eye are there and drawn: what shows the whole land waits for them (missions/lanterns/lawLantern.ts). */
export const farWoods = { stand: false };

/** How far that is, by how far a tier's single trees stand: the finest tier's own chunks reach far enough. */
export const beyondReach = (trees: number) => (trees >= 600 ? 0 : trees >= 380 ? 84 : 64);

/** The trees of `tiles` within `reach` of (x, z), in world `seed`. */
export function treesBeyond(tiles: Iterable<readonly [tx: number, tz: number, tile: TreeTile]>, x: number, z: number, reach: number, seed: number) {
  const out: number[] = [], hash = (a: number, b: number, salt: number) => vegRandom(seed, a, b, salt), half = TREE_TILE / 2;
  for (const [tx, tz, { data }] of tiles) {
    if (Math.max(Math.abs(tx * TREE_TILE + half - x), Math.abs(tz * TREE_TILE + half - z)) > reach + half) continue;
    for (let o = 0; o < data.length; o += FAR_TREE_STRIDE) {
      const tree = data[o], y = data[o + 1], at = data[o + 2];
      if (Math.hypot(tree - x, at - z) < reach) out.push(tree, y, at, Math.floor(Math.floor(data[o + 7]) / 2 / FAR_SHAPES), treeSeed(hash, Math.floor(tree), Math.floor(at)));
    }
  }
  return Float32Array.from(out);
}
