import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadTerrainWorker, workerVerbIo } from '../_support/terrainWorker.js';
import { FIRST_WORLD_SEED } from '../../src/world/worldSeed.ts';
import type { ChunkMesh } from '../../src/world/landMessages.ts';

// Cliffs as the worker cuts them (world/relief.ts), in the first world's mountains round (1040, -1680).
let io: { post(m: unknown): void; received: { type: string; payload: unknown }[] };
const held = new Map<string, ChunkMesh>();
const take = () => { for (const q of io.received.splice(0)) if (q.type === 'chunk_mesh') { const m = q.payload as ChunkMesh; held.set(`${m.cx}_${m.cz}`, m); } };
const chunk = (cx: number, cz: number) => { if (!held.has(`${cx}_${cz}`)) { io.post({ type: 'generate', payload: { cx, cz } }); take(); } return held.get(`${cx}_${cz}`)!; };
const edit = (cx: number, cz: number, [x, y, z]: readonly number[], blockType: number) => { io.post({ type: 'update_block', payload: { cx, cz, x, y, z, blockType } }); take(); };

beforeAll(async () => { await loadTerrainWorker(); }, 60_000);
beforeEach(() => {
  io = workerVerbIo({} as never) as unknown as typeof io;
  io.post({ type: 'init', payload: { seed: FIRST_WORLD_SEED, ground: 'smooth' } });
  io.received.length = 0; held.clear();
});

describe('a hole dug beside a cliff', () => {
  it('leaves the cliff across the seam drawn as the worker made it', () => {
    const shape = (m: ChunkMesh) => [m.cliffs!.positions.length, ...m.cliffs!.positions.filter((_, i) => i % 97 === 0)].join();
    let anew = 0;
    for (const [cx, cz, cell] of [[67, -109, [1, 112, 3]], [61, -111, [1, 146, 8]], [59, -109, [1, 107, 4]]] as const) {
      const was = chunk(cx, cz);
      chunk(cx + 1, cz);
      edit(cx + 1, cz, cell, 0);
      const now = chunk(cx, cz);
      if (shape(now) === shape(was)) continue;
      anew += 1;
      expect(now.positions, 'cliffs of another shape came as light alone').not.toBe(was.positions); // land.ts writes the light over what stands (LandMesh.relight)
    }
    expect(anew, 'SETUP: no cliff changed').toBeGreaterThan(1);
  });
});
