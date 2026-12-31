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

/** The corners of a chunk's plain surface by place, `dx` metres on, and how far in each is drawn. */
function drawn(m: ChunkMesh, dx = 0) {
  const c = m.cliffs!, surface = new Set<string>(), out = new Map<string, number>(), at = (p: Float32Array, i: number, u = 0, w = 0) => [p[i * 3]! + u + dx, p[i * 3 + 1]!, p[i * 3 + 2]! + w].map((v) => v.toFixed(2)).join();
  for (const i of c.surface) surface.add(at(m.positions, i));
  for (const i of c.surface.subarray(0, c.plain)) out.set(at(m.positions, i), 0);
  for (let i = 0; i < c.positions.length / 3; i++) { const u = c.uvs[i * 2]!, w = c.uvs[i * 2 + 1]!, key = at(c.positions, i, u, w); if (surface.has(key)) out.set(key, Math.max(out.get(key) ?? 0, Math.hypot(u, w))); }
  return out;
}
/** How far apart two chunks draw the corners of the seam between them, at worst. */
function slit(cx: number, cz: number) {
  const a = drawn(chunk(cx, cz)), b = drawn(chunk(cx + 1, cz), 16), both = [...a.keys()].filter((k) => b.has(k));
  expect(both.length, 'SETUP: the two share no corner').toBeGreaterThan(10);
  return Math.max(...both.map((k) => Math.abs(a.get(k)! - b.get(k)!)));
}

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

  it('opens no slit in it along the seam', () => {
    for (const [x, y, z] of [[990, 140, -1739], [1070, 131, -1733], [1118, 76, -1678]] as const) {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      const before = slit(cx, cz);
      expect(before, 'SETUP: it stood open').toBeLessThan(0.2);
      edit(cx, cz, [x - cx * 16, y, z - cz * 16], 0);
      expect(slit(cx, cz), `dug at ${x}, ${y}, ${z}`).toBeLessThan(before + 0.02);
    }
  });
});

describe('a block set against a cliff', () => {
  it('has the stone at its back, whichever chunk that stone is in', () => {
    let steep = 0;
    // Column 15 is a chunk's last, so half the stone behind these is the next chunk's.
    for (const [cx, cz] of [[62, -109], [65, -108], [66, -110], [68, -110]] as const) {
      const m = chunk(cx, cz), { positions: p, normals: n } = m;
      chunk(cx + 1, cz);
      const v = [...m.indices.subarray(0, m.surfaceIndexCount)].find((i) => n[i * 3 + 1]! < 0.45 && p[i * 3]! > 14.8 && p[i * 3]! < 15.4 && p[i * 3 + 2]! > 3 && p[i * 3 + 2]! < 13 && Math.abs(n[i * 3 + 2]!) > 0.8);
      if (v === undefined) continue;
      const cell = [0, 1, 2].map((k) => Math.floor(p[v * 3 + k]! + n[v * 3 + k]! * 0.8));
      if (cell[0]! > 15) continue;
      edit(cx, cz, cell, 3);
      steep += 1;
      for (const [x, from] of [[cx, 0], [cx + 1, 16]] as const) {
        const c = chunk(x, cz).cliffs!;
        for (let i = 0; i < c.positions.length / 3; i++) {
          const u = c.uvs[i * 2]!, w = c.uvs[i * 2 + 1]!, at = [c.positions[i * 3]! + u + from, c.positions[i * 3 + 1]!, c.positions[i * 3 + 2]! + w];
          if (Math.hypot(...at.map((a, k) => Math.max(cell[k]! - a, 0, a - cell[k]! - 1))) < 0.95) expect(Math.hypot(u, w), `behind ${cell} of ${cx}, ${cz}`).toBeLessThan(0.35);
        }
      }
      expect(slit(cx, cz)).toBeLessThan(0.2);
    }
    expect(steep, 'SETUP: no block was set').toBeGreaterThan(1);
  });
});

it('a tree on the edge of a cliff has ground under its whole foot', () => {
  io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
  const { trees, cliffs: c } = chunk(-31, 25), x = -482.5 + 31 * 16, z = 409.5 - 25 * 16;
  expect([...trees!], 'SETUP: no tree at (-482.5, 409.5)').toEqual(expect.arrayContaining([-482.5, 409.5]));
  let near = 0;
  for (let i = 0; i < c!.positions.length / 3; i++) {
    const u = c!.uvs[i * 2]!, w = c!.uvs[i * 2 + 1]!;
    if (Math.hypot(c!.positions[i * 3]! + u - x, c!.positions[i * 3 + 2]! + w - z) > 1.2) continue;
    near += 1;
    expect(Math.hypot(u, w)).toBeLessThan(0.35);
  }
  expect(near + c!.plain, 'SETUP: nothing is steep there').toBeGreaterThan(0);
});
