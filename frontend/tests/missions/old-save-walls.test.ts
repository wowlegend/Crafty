import { describe, it, expect, beforeAll } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { landBeforeMissions } from '../../src/world/heightAt.js';
import { missionSites, toWorld } from '../../src/missions/sites.js';
import { bellPlan } from '../../src/missions/bell/plan.js';
import { mirrorPlan } from '../../src/missions/mirror/plan.js';
import { wardAt } from '../../src/missions/stamp.js';
import { CHUNK_SIZE, chunkOf, voxelIndex } from '../../src/world/chunkLayout.js';
import { loadTerrainWorker, readVoxel, sendToWorker } from '../_support/terrainWorker.js';

/**
 * A save made before a mission stood where it stands may have a hole or a wall of the player's own in the middle of it. The
 * mission's stone wins, or the room opens onto the rock and the water runs out of the puzzle.
 */
const SEED = 12345;
const { noise2D } = makeWorldNoise(SEED);
const landAt = landBeforeMissions(noise2D);
type Cell = { x: number; y: number; z: number };

/** One cell of each ward the mission has, by scanning its blueprint. */
const PLANS = { bell: bellPlan, mirror: mirrorPlan };
function cellsOf(id: keyof typeof PLANS): Record<string, Cell | undefined> {
  const site = missionSites(noise2D, landAt)[id];
  const plan = PLANS[id]();
  const found: Record<string, Cell> = {};
  for (let h = plan.h0; h < plan.h0 + plan.nh; h++) {
    for (let x = plan.x0; x < plan.x0 + plan.nx; x++) {
      for (let z = plan.z0; z < plan.z0 + plan.nz; z++) {
        const w = toWorld(site, x + 0.5, z + 0.5);
        const cell = { x: Math.floor(w.x), y: site.floor + h, z: Math.floor(w.z) };
        const ward = wardAt(noise2D, landAt, cell.x, cell.y, cell.z);
        if (ward) found[ward] ??= cell;
      }
    }
  }
  return found;
}
const edit = ({ x, y, z }: Cell, block: number) => {
  const cx = chunkOf(x), cz = chunkOf(z);
  return [cx, cz, voxelIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE), block];
};

describe('an old save dug where a mission stands now', () => {
  beforeAll(loadTerrainWorker);

  it.each(['bell', 'mirror'] as const)('the stone of the %s stands', (id) => {
    const { stone } = cellsOf(id);
    if (!stone) throw new Error('SETUP: the mission has no stone');
    sendToWorker('load_modifications', { seed: SEED, modifications: [edit(stone, 0)] });
    expect(readVoxel(stone.x, stone.y, stone.z), 'the wall was dug away by the save').not.toBe(0);
  });

  it('what the player may break in the bell cave stays broken', () => {
    const { soft, crack } = cellsOf('bell');
    const open = crack ?? soft;
    if (!open) throw new Error('SETUP: nothing in the bell cave breaks');
    sendToWorker('load_modifications', { seed: SEED, modifications: [edit(open, 0)] });
    expect(readVoxel(open.x, open.y, open.z), "the player's own hole was filled in").toBe(0);
  });
});
