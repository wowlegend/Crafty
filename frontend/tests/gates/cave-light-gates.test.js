import { describe, it, expect, beforeAll } from 'vitest';
import { climateNoise, seedClimate } from '../../src/world/climate.js';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { homeCaves, floorAt } from '../../src/world/caves/where.ts';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../_support/terrainWorker.js';

// The dark under the ground is worked out with a chunk's mesh (world/caves/light.ts) and packed into its corners' shade.
const SEED = 12345, LANTERN = 16;
const io = workerVerbIo({});
const mesh = (cx, cz) => { io.post({ type: 'generate', payload: { cx, cz } }); return last(cx, cz); };
const last = (cx, cz) => io.received.findLast((m) => m.type === 'chunk_mesh' && m.payload.cx === cx && m.payload.cz === cz).payload;
const dark = (m, v) => Math.floor(m.ao[v] / 4) % 64, glows = (m) => m.ao.reduce((n, a) => n + (a >= 256), 0);

describe('the light under the ground', () => {
  beforeAll(async () => { await loadTerrainWorker(); seedClimate(SEED); sendToWorker('init', { seed: SEED, ground: 'smooth' }); });

  it('leaves the open land alone, on its steepest slopes too', () => {
    const noise = climateNoise();
    for (const [cx, cz] of [[20, -100], [5, 35], [117, 51], [2, 2]]) {
      const m = mesh(cx, cz), black = [];
      for (let v = 0; v < m.ao.length; v++) {
        const [x, y, z] = m.positions.slice(v * 3, v * 3 + 3);
        if (y > columnSurface(noise, cx * 16 + Math.floor(x), cz * 16 + Math.floor(z)).surfaceY - 0.3 && dark(m, v) > 0) black.push([x, y, z]);
      }
      expect(black, `dark on the open ground of ${cx},${cz}`).toEqual([]);
    }
  });

  it('leaves the wall of a house alone, though its foot stands in the ground', () => {
    const noise = climateNoise(), [cx, cz] = [5, 1], g = columnSurface(noise, cx * 16 + 8, cz * 16 + 8).surfaceY;
    mesh(cx, cz);
    io.post({ type: 'friend_edits', payload: { cells: Array.from({ length: 5 * 7 }, (_, i) => [cx * 16 + 5 + (i % 5), g - 1 + Math.floor(i / 5), cz * 16 + 8, 14]) } });
    const m = last(cx, cz), feet = [];
    for (let v = 0; v < m.ao.length; v++) if (m.colors[v * 3 + 2] < 0.5 && Math.abs(m.positions[v * 3 + 1] - g) < 2.1) feet.push(dark(m, v));
    expect(feet.length, 'SETUP: the wall is drawn from its foot').toBeGreaterThan(3);
    expect(Math.max(...feet)).toBe(0);
  });

  it('a lantern its host would not have shines no more', () => {
    const c = homeCaves(climateNoise())[0], n = c.nodes[c.roof + 5], x = Math.floor(n.x), z = Math.floor(n.z), y = Math.floor(floorAt(c, n.x, n.y + 1.5, n.z)) + 1, cx = x >> 4, cz = z >> 4;
    const before = glows(mesh(cx, cz));
    io.post({ type: 'update_block', payload: { cx, cz, x: x & 15, y, z: z & 15, blockType: LANTERN } });
    expect(glows(last(cx, cz)), 'SETUP: a lantern lights the walls').toBeGreaterThan(before);
    io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, null]] } });
    expect(glows(last(cx, cz))).toBe(before);
  });
});
