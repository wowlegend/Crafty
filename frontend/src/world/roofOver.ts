// roofOver.ts: how many trees spread their crowns over a place: what makes a wood's roof there, which light comes through in shafts (render/airLight.ts).
import { smoothstep } from '../utils/maths.ts';
import { chunkOf } from './chunkLayout.ts';
import { loadedTrees } from './loadedTrees.ts';
import { TREE_KINDS, TREE_STRIDE, type TreeKind } from './treeKinds.ts';

/** Within so many metres a crown is over one, and from so many it is not. */
const OVER_M = 8, OFF_M = 15;
const ROOFLESS: ReadonlySet<TreeKind> = new Set(['snag', 'sapling', 'stool', 'palm', 'coralbare']);
/** A tree whose foot is further under the eye than this has its crown under it too, metres. */
const TALL_M = 9;
const last = { x: Infinity, y: Infinity, z: Infinity, version: -1, much: 0 };

/** The trees over (x, y, z), those farther off counted for less. Asked every frame, and worked out anew each metre. */
export function treesOver(x: number, y: number, z: number): number {
  if (last.version === loadedTrees.version && Math.hypot(x - last.x, y - last.y, z - last.z) < 1) return last.much;
  last.x = x; last.y = y; last.z = z; last.version = loadedTrees.version; last.much = 0;
  for (let cx = chunkOf(x - OFF_M); cx <= chunkOf(x + OFF_M); cx++) for (let cz = chunkOf(z - OFF_M); cz <= chunkOf(z + OFF_M); cz++) {
    const trees = loadedTrees.chunks.get(`${cx}_${cz}`);
    for (let i = 0; trees && i < trees.length; i += TREE_STRIDE) {
      const kind = TREE_KINDS[trees[i + 3]!]; // none for a stump
      if (kind && !ROOFLESS.has(kind) && y - trees[i + 1]! < TALL_M) last.much += 1 - smoothstep(OVER_M, OFF_M, Math.hypot(trees[i]! - x, trees[i + 2]! - z));
    }
  }
  return last.much;
}
