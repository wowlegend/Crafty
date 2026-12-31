// brush.ts: going past a tree. A young one stops nobody (world/treeCut.ts isSolid): it bends out of the way and rustles, once a pass. A fir with snow on it, to whoever runs in under
// its boughs, lets a load of it go.
import { GameMethods } from '../GameMethods.ts';
import { breakVoice } from '../audio/voicePick.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { chunkOf } from './chunkLayout.ts';
import { loadedTrees } from './loadedTrees.ts';
import { STUMP, isSolid } from './treeCut.ts';
import { TREE_KIND, TREE_KINDS, TREE_STRIDE } from './treeKinds.ts';

const NEAR_M = 0.75, TALL_M = 2.4, LEFT_M = 1.3;
/** How near to a fir's trunk its boughs hang over one, metres, and how far off the next one is that may let go. */
const UNDER_M = 2.3, LET_GO_M = 5;
/** The one being passed: it has said so already. */
const past = { x: Infinity, z: Infinity }, slid = { x: Infinity, z: Infinity };

/** A body with its soles at (x, y, z) goes by at (vx, vz) metres a second. Asked every frame; it looks at the trees of one chunk. */
export function brushPast(x: number, y: number, z: number, vx: number, vz: number) {
  if (Math.hypot(x - past.x, z - past.z) > LEFT_M) past.x = past.z = Infinity; else return;
  const pace = Math.hypot(vx, vz);
  if (pace < 1.5) return;
  const trees = loadedTrees.chunks.get(`${chunkOf(x)}_${chunkOf(z)}`);
  for (let i = 0; trees && i < trees.length; i += TREE_STRIDE) {
    const dx = trees[i] - x, dz = trees[i + 2] - z, up = y - trees[i + 1];
    if (trees[i + 3] === TREE_KIND.snowpine && dx * dx + dz * dz < UNDER_M * UNDER_M && Math.abs(up) < TALL_M) {
      if (Math.hypot(slid.x - x, slid.z - z) < LET_GO_M) continue;
      slid.x = trees[i]; slid.z = trees[i + 2];
      // It comes down just ahead of them, on their way.
      GameMethods.scatter?.slide(x + vx * 0.3, trees[i + 1] + 3.1, z + vz * 0.3);
      useGameStore.getState().playSpatialSound?.(breakVoice('snow'), [x, y + 2, z], 0.5, 5);
      continue;
    }
    if (dx * dx + dz * dz > NEAR_M * NEAR_M || up < -1 || up > TALL_M || trees[i + 3] >= STUMP || isSolid(TREE_KINDS[trees[i + 3]])) continue;
    past.x = trees[i]; past.z = trees[i + 2];
    GameMethods.trees?.brush(past.x, past.z, vx / pace, vz / pace);
    useGameStore.getState().playSpatialSound?.(breakVoice('leaves'), [past.x, trees[i + 1] + 1, past.z], 0.45, 4);
    return;
  }
}
