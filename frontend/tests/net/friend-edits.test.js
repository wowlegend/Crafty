import { describe, it, expect, beforeAll, vi } from 'vitest';
import { GameMethods } from '../../src/GameMethods.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { breakUp } from '../../src/world/breakUp.ts';
import { surfaceBlockAt } from '../../src/world/climate.js';
import { DEFAULT_WORLD_SEED } from '../../src/world/worldSeed.js';
import { loadTerrainWorker, sendToWorker, readVoxel, workerVerbIo } from '../_support/terrainWorker.js';

// What a friend builds reaches the ground here through the real terrain worker, drawn chunk or not (net/worldSync.js).
const at = (cx, cz, x, y, z) => [cx * 16 + x, y, cz * 16 + z];
const edit = (...cells) => { const io = workerVerbIo({}); io.post({ type: 'friend_edits', payload: { cells } }); return io.received; };
const chunks = (msgs) => msgs.filter((m) => m.type === 'chunk_mesh').map((m) => `${m.payload.cx}_${m.payload.cz}`);

describe('a friend\'s edits in the ground', () => {
  beforeAll(async () => {
    await loadTerrainWorker();
    sendToWorker('init', { seed: DEFAULT_WORLD_SEED, ground: 'smooth' });
    sendToWorker('generate', { cx: 5, cz: 5 });
  });

  it('a block in a drawn chunk shows at once', () => {
    expect(chunks(edit([...at(5, 5, 8, 120, 8), 3]))).toEqual(['5_5']);
    expect(readVoxel(...at(5, 5, 8, 120, 8))).toBe(3);
  });

  it('is seen and heard where it is, dug and built, and a whole wall at once as a few blocks', () => {
    const heard = [], scatter = { breakUp: vi.fn(), settle: vi.fn() };
    useGameStore.setState({ playSpatialSound: (name, at) => heard.push([name, ...at]) });
    GameMethods.scatter = scatter;
    const [x, y, z] = at(5, 5, 3, 130, 3);
    const seenAndHeard = (...cells) => { heard.length = 0; vi.clearAllMocks(); edit(...cells).forEach(breakUp); return [heard, scatter.settle.mock.calls.length, scatter.breakUp.mock.calls.length]; };
    try {
      expect(seenAndHeard([x, y, z, 6])).toEqual([[['blockPlace:wood', x + 0.5, y + 0.5, z + 0.5]], 1, 0]);
      expect(seenAndHeard([x, y, z, 0])).toEqual([[['blockBreak:wood', x + 0.5, y + 0.5, z + 0.5]], 0, 1]);
      const wall = Array.from({ length: 40 }, (_, i) => [x + (i % 8), y + Math.floor(i / 8), z, 3]);
      expect(seenAndHeard(...wall)).toMatchObject([{ length: 3 }, 6, 0]);
      expect(seenAndHeard([...at(41, 41, 3, 130, 3), 3]), 'far off, nothing').toEqual([[], 0, 0]);
      edit(...wall.map(([a, b, c]) => [a, b, c, 0]));
    } finally { delete GameMethods.scatter; useGameStore.setState({ playSpatialSound: null }); }
  });

  it('a block far off draws nothing now, and is there when its chunk loads', () => {
    expect(chunks(edit([...at(40, 40, 8, 120, 8), 14]))).toEqual([]);
    sendToWorker('generate', { cx: 40, cz: 40 });
    expect(readVoxel(...at(40, 40, 8, 120, 8))).toBe(14);
  });

  it('a dig taken back leaves the ground as it was made, and the blocks beside it as built', () => {
    edit([...at(5, 5, 8, 120, 8), 3]);
    const cell = [0, 1, 2, 3, 4, 5].map((i) => at(5, 5, 2 + i * 2, 14 + i, 4)).find((c) => readVoxel(...c) !== 0);
    const was = readVoxel(...cell);
    expect(was).not.toBe(0);
    edit([...cell, 0]);
    expect(readVoxel(...cell)).toBe(0);
    expect(chunks(edit([...cell, null]))).toEqual(['5_5']);
    expect(readVoxel(...cell)).toBe(was);
    expect(readVoxel(...at(5, 5, 8, 120, 8))).toBe(3);
  });

  it('a dig taken back at a chunk\'s edge closes the chunk beside it too', () => {
    sendToWorker('generate', { cx: 7, cz: 5 });
    const made = workerVerbIo({});
    made.post({ type: 'generate', payload: { cx: 6, cz: 5 } });
    const meshOf = (msgs) => msgs.findLast((m) => m.type === 'chunk_mesh' && m.payload.cx === 6)?.payload.positions;
    const [x, , z] = at(7, 5, 0, 0, 8);
    const cell = [x, surfaceBlockAt(x, z).surfaceY, z];
    expect(meshOf(edit([...cell, 0])), 'SETUP: the dig did not reach the chunk beside it').not.toEqual(meshOf(made.received));
    const back = edit([...cell, null]);
    expect(chunks(back)).toEqual(['7_5', '6_5']);
    expect(meshOf(back)).toEqual(meshOf(made.received));
  });
});
