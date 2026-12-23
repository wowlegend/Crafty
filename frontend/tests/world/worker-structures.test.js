import { describe, it, expect, beforeAll } from 'vitest';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../_support/terrainWorker.js';
import { DEFAULT_WORLD_SEED } from '../../src/world/worldSeed.js';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { isDungeonChunk, roomCovered, DUNGEON_FLOOR_Y, DUNGEON_CENTRE_OFFSET } from '../../src/world/dungeonStamp.js';
import { guardianSpots } from '../../src/night/dungeonGuardians.js';
import { surfaceBlockAt } from '../../src/world/climate.js';
import { seaWholeHere } from '../../src/sea/seaClear.js';

// What the worker builds underground, read out of its own chunks.
const WOOD = 6, STONE = 3;
const landAt = (x, z) => surfaceBlockAt(x, z).surfaceY;

/** The ids at `cells` ([[x, y, z]] in chunk (cx, cz)), as the worker made them: taken out in one batch. */
function blocksAt(cx, cz, cells) {
  sendToWorker('generate', { cx, cz });
  const io = workerVerbIo({});
  io.post({ type: 'edit_cells', payload: { id: 1, blockType: 0, cells: cells.map(([x, y, z]) => ({ x, y, z })) } });
  const { broken } = io.received.find((m) => m.type === 'cells_edited').payload;
  const ids = new Map(broken.map((b) => [`${b.x},${b.y},${b.z}`, b.blockType]));
  return (x, y, z) => ids.get(`${x},${y},${z}`) ?? 0;
}

beforeAll(async () => {
  await loadTerrainWorker();
  sendToWorker('init', { seed: DEFAULT_WORLD_SEED, ground: 'smooth' });
});

describe('the wooden frames in the caves', () => {
  it('each stands on both its posts: none is built whose post falls in the next chunk', () => {
    // Frames cut by the chunk's edge stood at (60, 6, 0), (-40, 19, 0) and (80, 4, -80).
    let whole = 0;
    const broken = [];
    for (const [cx, cz] of [[3, 0], [-3, 0], [5, -5], [2, 2], [3, 3], [-4, 2], [6, -2], [-2, 5], [7, 7], [-6, -6], [4, 1], [-5, 3]]) {
      const middles = [], cells = [];
      for (let x = cx * 16; x < cx * 16 + 16; x++) for (let z = cz * 16; z < cz * 16 + 16; z++) {
        if (x % 10 !== 0 || z % 10 !== 0) continue;
        middles.push([x, z]);
        for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) for (let y = 1; y < 22; y++) {
          if (Math.floor((x + dx) / 16) === cx && Math.floor((z + dz) / 16) === cz) cells.push([x + dx, y, z + dz]);
        }
      }
      if (!middles.length) continue;
      const at = blocksAt(cx, cz, cells);
      for (const [x, z] of middles) for (let y = 1; y < 22; y++) {
        if (at(x, y, z) !== WOOD) continue;
        const [dx, dz] = x % 20 === 0 ? [0, 1] : [1, 0];
        if (at(x + dx, y, z + dz) === WOOD && at(x - dx, y, z - dz) === WOOD && at(x + dx, y - 1, z + dz) === WOOD && at(x - dx, y - 1, z - dz) === WOOD) whole += 1;
        else broken.push(`(${x}, ${y}, ${z})`);
      }
    }
    expect(broken).toEqual([]);
    expect(whole, 'SETUP: no frame stands in these chunks').toBeGreaterThan(2);
  });
});

describe('the dungeon rooms', () => {
  const near = (r) => {
    const out = [];
    for (let cx = -r; cx <= r; cx++) for (let cz = -r; cz <= r; cz++) if (isDungeonChunk(cx, cz)) out.push([cx, cz]);
    return out;
  };
  const covered = ([cx, cz]) => roomCovered(cx * 16 + DUNGEON_CENTRE_OFFSET, cz * 16 + DUNGEON_CENTRE_OFFSET, landAt);

  it('none hangs in the sea, and the worker and the watch agree which stand', () => {
    const altar = ([cx, cz]) => {
      const x = cx * 16 + 8, z = cz * 16 + 8;
      const at = blocksAt(cx, cz, [[x, DUNGEON_FLOOR_Y, z], [x + 6, DUNGEON_FLOOR_Y + 2, z]]);
      return at(x, DUNGEON_FLOOR_Y, z) === 4 && at(x + 6, DUNGEON_FLOOR_Y + 2, z) === STONE;
    };
    expect(covered([-13, 0]), 'SETUP: the sea bed at (-200, 8) has risen over the room that hung there').toBe(false);
    const rooms = near(14).filter(([cx, cz]) => !seaWholeHere(cx * 16 + 8, cz * 16 + 8));
    expect(rooms.filter((r) => altar(r) !== covered(r)).map(String)).toEqual([]);
    expect(rooms.filter(covered).length, 'SETUP: no room stands near home').toBeGreaterThan(5);
  });

  it('every guardian of a room has its floor under it: no cave frame stands on their places', () => {
    // A post stood on the third one's at (-40, -184), and it was thrown 40 m up to the grass.
    const rooms = near(16).filter(covered).filter(([cx, cz]) => !seaWholeHere(cx * 16 + 8, cz * 16 + 8));
    expect(rooms.map(String)).toContain('-3,-12');
    const off = [];
    for (const [cx, cz] of rooms) {
      const index = createGroundIndex();
      const io = workerVerbIo({});
      io.post({ type: 'generate', payload: { cx, cz } });
      index.setChunk(cx, cz, io.received.find((m) => m.type === 'chunk_mesh').payload);
      const site = { x: cx * 16 + 8.5, z: cz * 16 + 8.5 };
      for (const s of guardianSpots(site, 8)) {
        const floor = index.floorAt(s.x, s.z, DUNGEON_FLOOR_Y);
        if (!(Math.abs(floor - DUNGEON_FLOOR_Y) < 0.01)) off.push(`room ${cx},${cz} at (${s.x}, ${s.z}): ${floor}`);
      }
    }
    expect(off).toEqual([]);
  });
});
