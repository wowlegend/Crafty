import { describe, it, expect, beforeAll } from 'vitest';
import { climateNoise, seedClimate } from '../../src/world/climate.js';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { UNLIT } from '../../src/world/smoothSurface.ts';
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

  it('a lantern its host would not have shines no more', () => {
    const c = homeCaves(climateNoise())[0], n = c.nodes[c.roof + 5], x = Math.floor(n.x), z = Math.floor(n.z), y = Math.floor(floorAt(c, n.x, n.y + 1.5, n.z)) + 1, cx = x >> 4, cz = z >> 4;
    const before = glows(mesh(cx, cz));
    io.post({ type: 'update_block', payload: { cx, cz, x: x & 15, y, z: z & 15, blockType: LANTERN } });
    expect(glows(last(cx, cz)), 'SETUP: a lantern lights the walls').toBeGreaterThan(before);
    io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, null]] } });
    expect(glows(last(cx, cz))).toBe(before);
  });

  it('a friend\'s lantern is there at once, dark, and lights the walls of every chunk it reaches when its turn comes; gone, its light goes in its turn too', () => {
    const c = homeCaves(climateNoise())[0], n = c.nodes.find((o, i) => i > c.roof + 3 && [0, 15].includes(Math.floor(o.x) & 15)), x = Math.floor(n.x), z = Math.floor(n.z), y = Math.floor(floorAt(c, n.x, n.y + 1.5, n.z)) + 1, cx = x >> 4, cz = z >> 4;
    const bx = (x & 15) < 8 ? cx - 1 : cx + 1; // the nearer of the two beside it
    mesh(bx, cz); mesh(cx, cz);
    const walls = (m) => m.ao.reduce((n, a, v) => n + (a >= 256 && m.colors[v * 3] !== LANTERN), 0), all = () => [walls(last(cx, cz)), walls(last(bx, cz))], none = all();
    /** The marks on its faces: 0 where the pane shines. */
    const pane = () => { const m = last(cx, cz), out = new Set(); for (let v = 0; v < m.ao.length; v++) if (m.colors[v * 3] === LANTERN && m.colors[v * 3 + 2] < 0.5) out.add(m.colors[v * 3 + 2]); return [...out]; };
    const edit = (block) => io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, block]], waits: true } }), turn = () => io.post({ type: 'lanterns', payload: { cells: [[x, y, z]] } });
    edit(LANTERN);
    expect([all(), pane()]).toEqual([none, [UNLIT]]);
    turn();
    const lit = all();
    expect([lit[0] > none[0], lit[1] > none[1], pane()]).toEqual([true, true, [0]]);
    edit(0);
    expect([pane(), all()[1]]).toEqual([[], lit[1]]);
    edit(LANTERN);
    expect([pane(), all()[1]], 'put back before that, its pane does not blink').toEqual([[UNLIT], lit[1]]);
    turn();
    expect([pane(), all()]).toEqual([[0], lit]);
    edit(0);
    turn();
    expect(all()).toEqual(none);
    // Two side by side, one dark: each face is its own.
    io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, LANTERN]] } });
    io.post({ type: 'friend_edits', payload: { cells: [[x, y + 1, z, LANTERN]], waits: true } });
    expect(pane().sort()).toEqual([0, UNLIT]);
    io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, null], [x, y + 1, z, null]] } });
    expect(all()).toEqual(none);
  });
});
