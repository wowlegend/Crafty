import { describe, it, expect, beforeAll } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { landBeforeMissions } from '../../src/world/heightAt.js';
import { missionSites, toWorld } from '../../src/missions/sites.ts';
import { bellPlan } from '../../src/missions/bell/plan.js';
import { wardAt } from '../../src/missions/stamp.ts';
import { CHUNK_SIZE, chunkOf, voxelIndex } from '../../src/world/chunkLayout.js';
import { loadTerrainWorker, readVoxel, sendToWorker } from '../_support/terrainWorker.js';

/**
 * A mission's stone wins over what an old save dug there (tests/saves opens four such saves), but what the player may break
 * in it stays broken when they come back.
 */
const SEED = 12345;
const { noise2D } = makeWorldNoise(SEED);
const landAt = landBeforeMissions(noise2D);
type Cell = { x: number; y: number; z: number };

/** One cell of each ward the Sunken Bell has, by scanning its blueprint. */
function cellsOfTheBell(): Record<string, Cell | undefined> {
  const site = missionSites(noise2D, landAt).bell;
  const plan = bellPlan();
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

describe('a save that broke what may be broken', () => {
  beforeAll(loadTerrainWorker);

  it('what the player may break in the bell cave stays broken', () => {
    const { soft, crack } = cellsOfTheBell();
    const open = crack ?? soft;
    if (!open) throw new Error('SETUP: nothing in the bell cave breaks');
    sendToWorker('load_modifications', { seed: SEED, modifications: [edit(open, 0)] });
    expect(readVoxel(open.x, open.y, open.z), "the player's own hole was filled in").toBe(0);
  });
});
