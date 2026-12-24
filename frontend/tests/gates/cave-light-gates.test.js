import { describe, it, expect, beforeAll } from 'vitest';
import { climateNoise, seedClimate } from '../../src/world/climate.js';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { SPOT } from '../../src/world/caves/ore.ts';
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

  it('comes in at the side of a hill, a little less with every step', () => {
    const noise = climateNoise(), top = (wx, wz) => columnSurface(noise, wx, wz).surfaceY;
    // The first place where the land goes up more than a cell in one step towards +x, and stays up.
    const place = () => { for (let wz = 0; wz < 1600; wz += 5) for (let wx = 0; wx < 1600; wx += 1) if ((wx & 15) < 11 && [1, 2, 3, 4, 5].every((i) => top(wx + i, wz) > top(wx, wz) + 1)) return [wx, wz]; };
    const [wx, wz] = place(), cx = wx >> 4, cz = wz >> 4, x = wx & 15, z = wz & 15;
    const y = top(wx, wz) + 1, light = (at) => { io.post({ type: 'light_at', payload: { cx, cz, x: at, y, z } }); return io.received.findLast((m) => m.type === 'light_is').payload.bright; };
    mesh(cx, cz);
    io.post({ type: 'friend_edits', payload: { cells: [1, 2, 3, 4].map((i) => [wx + i, y, wz, 0]) } });
    const all = [0, 1, 2, 3, 4].map((i) => light(x + i));
    expect(all[0]).toBe(1);
    expect(all[1]).toBeGreaterThan(0.8);
    for (let i = 1; i < 5; i++) expect(all[i]).toBeLessThan(all[i - 1]);
  });

  it('a piece of ore struck off takes its light from the walls round it, and sends nobody the shape of ground that is as it was', () => {
    const c = homeCaves(climateNoise())[0], { x, z } = c.veins.find((v) => v.heart), held = new Map();
    for (let cx = (x >> 4) - 1; cx <= (x >> 4) + 1; cx++) for (let cz = (z >> 4) - 1; cz <= (z >> 4) + 1; cz++) held.set(`${cx}_${cz}`, mesh(cx, cz));
    const ore = [...held.values()].flatMap(({ cx, cz, ores }) => Array.from({ length: (ores?.length ?? 0) / SPOT }, (_, i) => ({ cx, cz, cell: ores[i * SPOT + 7] })));
    let relit = 0;
    for (const { cx, cz, cell } of ore.slice(0, 8)) {
      const from = io.received.length;
      io.post({ type: 'update_block', payload: { cx, cz, x: cell % 16, y: Math.floor(cell / 256), z: Math.floor(cell / 16) % 16, blockType: 0 } });
      for (const { type, payload: m } of io.received.slice(from)) {
        if (type !== 'chunk_mesh') continue;
        const key = `${m.cx}_${m.cz}`, was = held.get(key);
        held.set(key, m);
        if (m.positions === was.positions) { if (m.ao !== was.ao) relit++; } else expect(m.positions, `${key} came again as it was`).not.toEqual(was.positions);
      }
    }
    expect(relit, 'SETUP: none of them lit a chunk beside its own').toBeGreaterThan(0);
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
