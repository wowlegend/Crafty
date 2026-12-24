import { describe, it, expect, beforeAll } from 'vitest';
import { climateNoise, seedClimate } from '../../src/world/climate.js';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { SPOT } from '../../src/world/caves/ore.ts';
import { UNLIT } from '../../src/world/smoothSurface.ts';
import { homeCaves, floorAt } from '../../src/world/caves/where.ts';
import { insideOf } from '../../src/world/caves/shape.ts';
import { fungiOf, lampOf, rootOf } from '../../src/world/caves/growth.ts';
import { askEyeLight, eyeLight, followEyeLight, hearEyeLight } from '../../src/world/caves/eyeLight.ts';
import { setPlayerPoint } from '../../src/game/playerPoint.ts';
import { EYE_HEIGHT_M } from '../../src/combat/swingOrigin.ts';
import { landBeforeMissions } from '../../src/world/heightAt.ts';
import { seaPlace } from '../../src/sea/seaColumn.ts';
import { ISLANDS } from '../../src/sea/seaLand.ts';
import { toWorld } from '../../src/missions/sites.ts';
import { CAVE_FLOOR, MOUTH } from '../../src/missions/maps/cave.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../_support/terrainWorker.js';

// The dark under the ground is worked out with a chunk's mesh (world/caves/light.ts) and packed into its corners' shade.
const SEED = 12345, LANTERN = 16;
const io = workerVerbIo({});
const mesh = (cx, cz) => { io.post({ type: 'generate', payload: { cx, cz } }); return last(cx, cz); };
const last = (cx, cz) => io.received.findLast((m) => m.type === 'chunk_mesh' && m.payload.cx === cx && m.payload.cz === cz).payload;
const dark = (m, v) => Math.floor(m.ao[v] / 4) % 64, glows = (m) => m.ao.reduce((n, a) => n + (a >= 256), 0);
/** What an eye at a place in the world is told. */
const told = (x, y, z) => { const cx = x >> 4, cz = z >> 4; io.post({ type: 'light_at', payload: { cx, cz, x: x - cx * 16, y, z: z - cz * 16 } }); return io.received.findLast((m) => m.type === 'light_is').payload; };
const mesh3 = (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) mesh((x >> 4) + dx, (z >> 4) + dz); };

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
    const y = top(wx, wz) + 1, light = (at) => told(cx * 16 + at + 0.5, y + 0.5, wz + 0.5).bright;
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

  it('is no darker by the wall of an open way in than in its middle', () => {
    let asked = 0;
    for (const c of homeCaves(climateNoise())) {
      mesh3(c.nodes[1].x, c.nodes[1].z);
      const a = c.nodes[0], b = c.nodes[c.roof - 1], ax = c.into.x, az = c.into.z;
      for (let t = 0; t < 1; t += 0.05) for (const side of [-1, 1]) {
        const mx = a.x + (b.x - a.x) * t, mz = a.z + (b.z - a.z) * t, y = floorAt(c, mx, a.y + (b.y - a.y) * t + 1.4, mz) + 1.57;
        let d = 0; // as near to the wall as a body comes
        while (d < 8 && insideOf(c, mx - az * (d + 0.05) * side, y, mz + ax * (d + 0.05) * side) > 0.45) d += 0.05;
        const x = mx - az * d * side, z = mz + ax * d * side;
        if (d >= 8 || y >= columnSurface(climateNoise(), Math.floor(x), Math.floor(z)).surfaceY || told(mx, y, mz).bright < 1) continue;
        asked++;
        expect(told(x, y, z).bright, `${c.id}, ${d.toFixed(1)} m off its middle`).toBeGreaterThan(0.5);
      }
    }
    expect(asked, 'SETUP: such places').toBeGreaterThan(20);
  });

  it('comes in under the jaw of Skull Rock, whose cave no hill\'s is', () => {
    const noise = climateNoise(), sea = seaPlace(noise, landBeforeMissions(noise)), rock = ISLANDS.find((i) => i.id === 'skull'), y = SEA_LEVEL + CAVE_FLOOR + 1.6;
    const at = (v) => { const p = toWorld(sea, rock.x, rock.z + v); return told(p.x, y, p.z).bright; }, mid = toWorld(sea, rock.x, rock.z + 6);
    mesh3(mid.x, mid.z);
    expect(at(MOUTH.v)).toBe(1);
    const down = [9, 7, 5, 3, 1].map(at);
    expect(down[1], 'a step or two in').toBeGreaterThan(0.6);
    for (let i = 1; i < 5; i++) expect(down[i]).toBeLessThan(down[i - 1]);
    expect(down[4]).toBeGreaterThan(0.1);
    const back = toWorld(sea, rock.x, rock.z - 11), out = toWorld(sea, rock.x, rock.z + 40), { open, share } = lookFrom(back.x, y, back.z);
    expect(open, 'at the back of its hall').toBeLessThan(0.1);
    expect(share(out.x, SEA_LEVEL, out.z), 'the sea before it').toBe(1);
  });

  /** A player's eye comes to a place and stays; answers what the sky's light is times at any other (render/skyLightNode.ts), and at the eye. */
  const lookFrom = (x, y, z) => {
    setPlayerPoint({ x, y: y - EYE_HEIGHT_M, z });
    hearEyeLight(told(x, y, z));
    followEyeLight(100);
    const { way, open } = eyeLight, share = (px, py, pz) => Math.min(1, Math.max(open, px * way.x + py * way.y + pz * way.z + way.w));
    return { open, share, here: share(x, y, z) };
  };
  it('is whole on all that is seen from inside past the mouth, and as little on what is in there as the eye has', () => {
    for (const c of homeCaves(climateNoise())) {
      const { mouth: m, into, nodes, roof } = c;
      mesh3(m.x, m.z); mesh3(nodes[roof + 4].x, nodes[roof + 4].z);
      let darkest = 1;
      for (let i = roof + 1; i < roof + 6; i++) { // as far in as the mouth is seen from
        const n = nodes[i], y = floorAt(c, n.x, n.y + 1.4, n.z) + 1.57, { open, share, here } = lookFrom(n.x, y, n.z);
        darkest = Math.min(darkest, open);
        for (const far of [5, 12, 30, 90, 600]) for (const side of [-0.35, 0, 0.35]) for (const up of [-0.2, 0, 0.15]) {
          expect(share(m.x - (into.x - into.z * side) * far, m.y + 1.5 + up * far, m.z - (into.z + into.x * side) * far), `${c.id}: ${far} m out, from ${i - roof} posts in`).toBe(1);
        }
        expect(here).toBeLessThan(open + 0.1);
        const back = nodes[i + 2];
        expect(share(back.x, back.y + 1, back.z), 'further in').toBeLessThan(open + 0.02);
      }
      expect(darkest, 'SETUP: it was dark in there').toBeLessThan(0.1);
    }
    expect(lookFrom(8, 90, 8).share(4000, 0, -3000), 'and out under the sky all of it').toBe(1);
  });

  it('is asked for as the player goes and the ground changes, and never while both stand still', () => {
    let now = 1e6, asked = 0;
    const second = (ground, vx = 0) => { const before = asked; for (let i = 0; i < 60; i++) { setPlayerPoint({ x: x += vx / 60, y: 30, z: 5 }); askEyeLight(() => { asked += 1; }, now += 1000 / 60, ground); } return asked - before; };
    let x = 5;
    expect(second(7), 'the first time').toBe(1);
    expect(second(7), 'standing in the dark').toBe(0);
    expect(second(8), 'a block was dug').toBe(1);
    expect(second(8, 4), 'at a walk').toBeGreaterThan(3);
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

  /** The chunks round (cx, cz) whose walls stand elsewhere, or in another light, than they would if they were made now. */
  const stale = (cx, cz) => {
    const out = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const was = last(cx + dx, cz + dz), now = mesh(cx + dx, cz + dz);
      if (['positions', 'ao'].some((part) => now[part].some((a, i) => a !== was[part][i]))) out.push(`${cx + dx}_${cz + dz}`);
    }
    return out;
  };
  it('falls on a wall that is whole where two chunks meet, when a block is set against it there', () => {
    const [c] = homeCaves(climateNoise());
    let set = 0;
    for (let x = c.x0 | 15; x < c.x1; x += 16) for (let z = Math.floor(c.z0); z < c.z1 && set < 5; z += 3) for (let y = Math.floor(c.y0) + 1; y < c.y1; y++) {
      const d = insideOf(c, x + 0.5, y + 0.5, z + 0.5);
      if (d < 0 || d > 0.4) continue;
      mesh3(x, z);
      const from = io.received.length;
      io.post({ type: 'edit_cells', payload: { id: 1, blockType: 2, cells: [{ x, y, z, seq: 1 }] } });
      if (!io.received.slice(from).some((m) => m.type === 'cells_edited' && m.payload.applied.length)) continue;
      set += 1;
      expect(stale(x >> 4, z >> 4), `a block at ${x}, ${y}, ${z}`).toEqual([]);
      break;
    }
    expect(set, 'SETUP: blocks against the wall').toBe(5);
  });

  it('moves on the walls of the next chunk too, when rock beside ore is dug and when a friend\'s lantern is taken back', () => {
    const [c] = homeCaves(climateNoise()), v = c.veins.find((o) => o.heart) ?? c.veins[0], cx = v.x >> 4, cz = v.z >> 4, dig = { blockType: 0, source: 'player' };
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) mesh(cx + dx, cz + dz);
    let dug = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const at = { cx: cx + dx, cz: cz + dz }, ores = last(at.cx, at.cz).ores ?? [];
      for (let i = 0; i < ores.length && dug < 8; i += SPOT) {
        const cell = ores[i + 7], from = io.received.length;
        io.post({ type: 'update_block', payload: { ...at, x: cell % 16, y: (cell >> 8) + 1, z: (cell >> 4) % 16, ...dig } });
        if (!io.received.slice(from).some((m) => m.type === 'block_broken')) continue; // it was open there already
        dug += 1;
        expect(stale(at.cx, at.cz), `the rock over cell ${cell} of ${at.cx}_${at.cz} was dug`).toEqual([]);
      }
    }
    expect(dug, 'SETUP: rock over ore was dug').toBeGreaterThan(3);
    const n = c.nodes[c.roof + 5], x = Math.floor(n.x), z = Math.floor(n.z), y = Math.floor(floorAt(c, n.x, n.y + 1.5, n.z)) + 1;
    mesh3(x, z);
    for (const block of [LANTERN, null]) {
      io.post({ type: 'friend_edits', payload: { cells: [[x, y, z, block]] } });
      expect(stale(x >> 4, z >> 4), `a friend's cell is ${block}`).toEqual([]);
    }
  });

  it('of a fungus goes from the next chunk\'s walls with the rock it holds on to, and is back there with a block in its place', () => {
    const [c] = homeCaves(climateNoise()), into = (f) => (lampOf(f).x - (rootOf(f)[0] >> 4) * 16), f = fungiOf(c).findLast((o) => into(o) > 12), [x, y, z] = rootOf(f), cx = x >> 4, cz = z >> 4;
    mesh(cx, cz);
    const walls = () => last(cx + 1, cz).ao.join(), dig = (blockType) => { io.post({ type: 'update_block', payload: { cx, cz, x: x & 15, y, z: z & 15, blockType } }); return walls(); };
    mesh(cx + 1, cz);
    const lit = walls(), dug = dig(0);
    expect(dug === lit).toBe(false);
    expect(dig(2) === lit).toBe(true);
  });

  it('is not worked out again for a block of ore that a player sets down, which does not shine', () => {
    const [cx, cz] = [2, 2], y = columnSurface(climateNoise(), cx * 16 + 8, cz * 16 + 8).surfaceY + 1;
    mesh3(cx * 16, cz * 16);
    for (const blockType of [11, 0]) {
      const from = io.received.length;
      io.post({ type: 'update_block', payload: { cx, cz, x: 8, y, z: 8, blockType } });
      expect(io.received.slice(from).filter((m) => m.type === 'chunk_mesh').map((m) => `${m.payload.cx}_${m.payload.cz}`)).toEqual([`${cx}_${cz}`]);
    }
  });
});
