import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK_SIZE, chunkOf, voxelIndex } from '../../src/world/chunkLayout.js';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { CARVED } from '../../src/world/worldSeed.ts';
import { STUMP } from '../../src/world/treeCut.ts';
import { TREE_STRIDE, TREE_KINDS } from '../../src/world/treeKinds.js';
import { loadTerrainWorker, workerVerbIo, readVoxel } from '../_support/terrainWorker.js';

// A tree is drawn as its model and a felled one as its stump, never as blocks (world/treeSpots.ts, world/treeCut.ts): the real worker grows a chunk, each tree
// rides its mesh as a spot, and its cells collide as a mesh of their own.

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
    const down = answer('fell', { cx, cz, x, z, stump: false, source: 'player' }).find((m) => m.type === 'tree_felled').payload;
    expect(down).toMatchObject({ was: 'whole', left: 'stump', source: 'player' });
    expect(down.cells).toEqual([[cx * CHUNK_SIZE + x, y + 1, cz * CHUNK_SIZE + z]]);
    expect(answer('fell', { cx, cz, x, z, stump: false, source: 'player' }), 'a click that was still on the tree takes nothing of its stump').toEqual([]);
    const out = answer('fell', { cx, cz, x, z, stump: true, source: 'player' }).find((m) => m.type === 'tree_felled').payload;
    expect(out).toMatchObject({ was: 'stump', left: 'gone', wood: 1, leaves: 0 });
    expect(answer('fell', { cx, cz, x, z, stump: true }), 'and then there is nothing to hit').toEqual([]);
  });

  it('wood put over a stump is a block like any other, and one put on it takes its place', () => {
    const [x, y, z] = spots[0], [cx, , cz] = [Math.floor(x), 0, Math.floor(z)];
    const place = (up, blockType) => answer('edit_cells', { id: 1, blockType, cells: [{ x: cx, y: y + up, z: cz }] });
    const bare = meshOf(answer('edit_cells', { id: 0, blockType: 0, cells: [] })) ?? before;
    const wood = place(2, WOOD);
    expect(wood.find((m) => m.type === 'cells_edited').payload.applied).toEqual([0]);
    expect(meshOf(wood).positions.length, 'it is drawn').toBeGreaterThan(bare.positions.length);
    const on = place(0, 3), gone = on.find((m) => m.type === 'tree_felled');
    expect(on.find((m) => m.type === 'cells_edited').payload.applied).toEqual([0]);
    expect(gone.payload).toMatchObject({ was: 'stump', left: 'gone' });
    expect(gone.payload.source, 'nobody is paid for it').toBe(undefined);
    expect(readVoxel(cx, y, cz)).toBe(3);
    expect(readVoxel(cx, y + 2, cz), 'and the wood over it stays').toBe(WOOD);
  });

  it('a world saved with a tree cut through and its crown hanging, as they used to, loads with the crown down', () => {
    const [x, y, z, kind] = spots[2], c = at(spots[2]);
    io.post({ type: 'load_modifications', payload: { modifications: [[CX, CZ, voxelIndex(c.x, y + 2, c.z), 0]] } });
    const again = meshOf(answer('generate', { cx: CX, cz: CZ }));
    expect(spotsOf(again.trees).find((s) => s[0] === x && s[2] === z)[3]).toBe(kind + STUMP);
    expect(readVoxel(Math.floor(x), y + 3, Math.floor(z))).toBe(0);
  });

  it('a tree dug out from under stays gone when its hole is filled, and a new world owes nothing of the last', () => {
    io.post({ type: 'load_modifications', payload: { modifications: [] } });
    answer('generate', { cx: CX, cz: CZ });
    const [x, y, z] = spots[1], c = at(spots[1]), foot = [Math.floor(x), y - 1, Math.floor(z)];
    const dug = answer('update_block', { ...c, y: y - 1, blockType: 0, source: 'player' }).find((m) => m.type === 'tree_felled');
    expect(dug.payload).toMatchObject({ was: 'whole', left: 'gone' });
    expect(answer('edit_cells', { id: 2, blockType: 2, cells: [{ x: foot[0], y: foot[1], z: foot[2] }] }).some((m) => m.type === 'tree_felled')).toBe(false);
    answer('unload', { cx: CX, cz: CZ });
    expect(spotsOf(meshOf(answer('generate', { cx: CX, cz: CZ })).trees).some((s) => s[0] === x && s[2] === z), 'it grew again').toBe(false);
    io.post({ type: 'load_modifications', payload: { modifications: [] } });
    const far = answer('generate', { cx: CX, cz: CZ });
    expect(spotsOf(meshOf(far).trees).length).toBe(spots.length);
    const [px, py, pz] = [spots[2][0], spots[2][1] - 1, spots[2][2]].map(Math.floor);
    expect(answer('edit_cells', { id: 3, blockType: 0, cells: [{ x: px + 2, y: py, z: pz }] }).some((m) => m.type === 'tree_felled'), 'a dig elsewhere fells nothing').toBe(false);
  });
});

describe('trees in a swamp\'s shallows', () => {
  it('each can be felled, and its stump cleared, though the trunk stands a metre deep', () => {
    const seed = 12345 + CARVED, { noise2D } = makeWorldNoise(seed), wet = (x, z) => { const s = columnSurface(noise2D, Math.floor(x), Math.floor(z)); return s.biome.name === 'swamp' && s.surfaceY < SEA_LEVEL; };
    io.post({ type: 'init', payload: { seed, ground: 'smooth' } });
    io.post({ type: 'load_modifications', payload: { seed, modifications: [] } });
    let met = 0;
    for (let r = 300; r < 4000 && met < 4; r += 40) for (let a = 0; a < 6.28 && met < 4; a += 40 / r) {
      const px = Math.cos(a) * r, pz = Math.sin(a) * r;
      if (!wet(px, pz)) continue;
      const cx = chunkOf(px), cz = chunkOf(pz);
      for (const [x, , z, kind] of spotsOf(meshOf(answer('generate', { cx, cz })).trees)) {
        if (!wet(x, z)) continue;
        met += 1;
        const at = { cx, cz, x: Math.floor(x) - cx * CHUNK_SIZE, z: Math.floor(z) - cz * CHUNK_SIZE, source: 'player' };
        const left = [false, true].map((stump) => answer('fell', { ...at, stump }).find((m) => m.type === 'tree_felled')?.payload.left);
        expect(left, `a ${TREE_KINDS[kind]} at ${x}, ${z}`).toEqual(['stump', 'gone']);
      }
      answer('unload', { cx, cz });
    }
    expect(met, 'SETUP: trees whose foot is under water').toBeGreaterThan(3);
  });
});
