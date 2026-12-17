import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { TREE_STRIDE, TREE_KINDS } from '../../src/world/treeKinds.js';
import { loadTerrainWorker, workerVerbIo, readVoxel } from '../_support/terrainWorker.js';

// A STANDING TREE IS DRAWN AS ITS MODEL, AND A FELLED ONE AS ITS BLOCKS (world/treeSpots.js, render/TreeField.jsx). The
// real terrain worker grows a chunk on cube ground; each tree it grew rides the chunk_mesh as a spot, its cells leave the
// drawn mesh for their own collision trimesh (`treeShape`), and its blocks stay in the chunk's data, so mining a trunk
// cell still breaks wood. Once one trunk cell is gone the tree's spot leaves and the rest of it is drawn as cubes again.
//
// WHAT THIS DOES NOT CHECK: how the models look (the lookbook frames), the instanced field's slots (tests/render/
// treeField.test.js) or the smooth ground's foot (smooth-ground-physics-gates builds a chunk's tree collider).

const CX = 2, CZ = -3, WOOD = 6;
let io;

beforeAll(async () => {
  await loadTerrainWorker();
  io = workerVerbIo({ onBroken: () => {} });
  io.post({ type: 'init', payload: { seed: 12345 } });
  io.post({ type: 'load_modifications', payload: { modifications: [] } });
});

/** What the worker answered to one message. */
function answer(type, payload) {
  const from = io.received.length;
  io.post({ type, payload });
  return io.received.slice(from);
}
const meshOf = (replies) => replies.find((m) => m.type === 'chunk_mesh')?.payload;
const spotsOf = (trees) => Array.from({ length: trees.length / TREE_STRIDE }, (_, i) => Array.from(trees.subarray(i * TREE_STRIDE, (i + 1) * TREE_STRIDE)));

describe('trees on cube ground', () => {
  it('a standing tree rides the mesh as a spot; one broken trunk cell gives it back to the cubes', () => {
    const before = meshOf(answer('generate', { cx: CX, cz: CZ }));
    expect(before, 'SETUP: the chunk meshed').toBeTruthy();
    const spots = spotsOf(before.trees);
    expect(spots.length, 'SETUP: the chunk grows trees').toBeGreaterThan(1);
    for (const [x, , z, kind, seed] of spots) {
      expect(Math.floor(x / CHUNK_SIZE), 'a spot lies in its chunk').toBe(CX);
      expect(Math.floor(z / CHUNK_SIZE)).toBe(CZ);
      expect(TREE_KINDS[kind], `kind ${kind}`).toBeTruthy();
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(1);
    }
    expect(before.treeShape.indices.length, 'the standing trees collide').toBeGreaterThan(0);

    // A model stands on the top of the cell under its trunk: that cell is the ground, the spot's own is the trunk's foot.
    const [x, y, z] = spots[0];
    const under = readVoxel(Math.floor(x), y - 1, Math.floor(z));
    expect([0, WOOD, 7], `the cell under the spot holds ${under}`).not.toContain(under);
    // Fell the tree at its foot: the cell is still wood, so the break pays wood back.
    const lx = Math.floor(x) - CX * CHUNK_SIZE, lz = Math.floor(z) - CZ * CHUNK_SIZE;
    const replies = answer('update_block', { cx: CX, cz: CZ, x: lx, y, z: lz, blockType: 0 });
    expect(replies.find((m) => m.type === 'block_broken')?.payload.blockType, 'a trunk cell is still wood').toBe(WOOD);
    const after = meshOf(replies);
    const left = spotsOf(after.trees);
    expect(left.length, 'the felled tree left the field').toBe(spots.length - 1);
    expect(left).toEqual(spots.slice(1));
    expect(after.positions.length, 'the rest of the felled tree is drawn as cubes').toBeGreaterThan(before.positions.length);
    expect(after.treeShape.indices.length, 'and no longer collides as a standing tree').toBeLessThan(before.treeShape.indices.length);
  });
});
