import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK_SIZE, voxelIndex } from '../../src/world/chunkLayout.js';
import { STUMP } from '../../src/world/treeCut.ts';
import { TREE_STRIDE, TREE_KINDS } from '../../src/world/treeKinds.js';
import { loadTerrainWorker, workerVerbIo, readVoxel } from '../_support/terrainWorker.js';

// A TREE IS DRAWN AS ITS MODEL, AND A FELLED ONE AS ITS STUMP, NEVER AS BLOCKS (world/treeSpots.ts, world/treeCut.ts, render/trees). The
// real terrain worker grows a chunk on cube ground; each tree it grew rides the chunk_mesh as a spot, and its cells leave the
// drawn mesh for a trimesh of their own (`treeShape`).
//
// WHAT THIS DOES NOT CHECK: how the trees look (npm run draw), which draw holds each (tests/render/trees.test.js) or the smooth
// ground's foot (smooth-ground-physics-gates builds a chunk's tree collider).

const CX = 5, CZ = 2, WOOD = 6;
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
  let before, spots;
  const at = ([x, y, z]) => ({ cx: CX, cz: CZ, x: Math.floor(x) - CX * CHUNK_SIZE, y, z: Math.floor(z) - CZ * CHUNK_SIZE });

  it('a standing tree rides the mesh as a spot', () => {
    before = meshOf(answer('generate', { cx: CX, cz: CZ }));
    expect(before, 'SETUP: the chunk meshed').toBeTruthy();
    spots = spotsOf(before.trees);
    expect(spots.length, 'SETUP: the chunk grows trees').toBeGreaterThan(2);
    for (const [x, , z, kind, seed] of spots) {
      expect(Math.floor(x / CHUNK_SIZE), 'a spot lies in its chunk').toBe(CX);
      expect(Math.floor(z / CHUNK_SIZE)).toBe(CZ);
      expect(TREE_KINDS[kind], `kind ${kind}`).toBeTruthy();
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(1);
    }
    expect(before.treeShape.indices.length, 'the standing trees collide').toBeGreaterThan(0);
  });

  it('one trunk cell cut brings the whole tree down to its stump, says so, and draws no cube of it', () => {
    const [x, y, z, kind] = spots[0], cell = at(spots[0]);
    const replies = answer('update_block', { ...cell, y: y + 2, blockType: 0, source: 'player' }), after = meshOf(replies);
    expect(replies.find((m) => m.type === 'block_broken')?.payload.blockType, 'the cell itself is still wood').toBe(WOOD);
    const fell = replies.find((m) => m.type === 'tree_felled').payload;
    expect(fell).toMatchObject({ x, y, z, kind, was: 'whole', left: 'stump', source: 'player' });
    expect(fell.wood).toBeGreaterThan(1);
    expect(fell.leaves).toBeGreaterThan(0);
    expect(spotsOf(after.trees)).toEqual([[x, y, z, kind + STUMP, spots[0][4]], ...spots.slice(1)]);
    expect(after.positions.length, 'the ground is drawn as it was').toBe(before.positions.length);
    for (const up of [1, 2, 3, 4]) expect(readVoxel(Math.floor(x), y + up, Math.floor(z)), `${up} over the stump`).toBe(0);
  });

  it("a feller's last blow takes the trunk over the stump and pays all of it; the next takes the stump", () => {
    const [, y] = spots[1], { cx, cz, x, z } = at(spots[1]);
    const down = answer('fell', { cx, cz, x, z, source: 'player' }).find((m) => m.type === 'tree_felled').payload;
    expect(down).toMatchObject({ was: 'whole', left: 'stump', source: 'player' });
    expect(down.cells).toEqual([[cx * CHUNK_SIZE + x, y + 1, cz * CHUNK_SIZE + z]]);
    const out = answer('fell', { cx, cz, x, z, source: 'player' }).find((m) => m.type === 'tree_felled').payload;
    expect(out).toMatchObject({ was: 'stump', left: 'gone', wood: 1, leaves: 0 });
    expect(answer('fell', { cx, cz, x, z }), 'and then there is nothing to hit').toEqual([]);
  });

  it('a world saved with a tree cut through and its crown hanging, as they used to, loads with the crown down', () => {
    const [x, y, z, kind] = spots[2], c = at(spots[2]);
    io.post({ type: 'load_modifications', payload: { modifications: [[CX, CZ, voxelIndex(c.x, y + 2, c.z), 0]] } });
    const again = meshOf(answer('generate', { cx: CX, cz: CZ }));
    expect(spotsOf(again.trees).find((s) => s[0] === x && s[2] === z)[3]).toBe(kind + STUMP);
    expect(readVoxel(Math.floor(x), y + 3, Math.floor(z))).toBe(0);
  });
});
