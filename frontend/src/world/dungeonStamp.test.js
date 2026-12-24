// Where the dungeon rooms are (world/dungeonStamp.ts): the worker stamps them and the main thread finds them by one rule, which old saves rest on.
import { describe, it, expect } from 'vitest';
import { DUNGEON_HALF_EXTENT, blueprintHalfExtent, dungeonSiteNear, isDungeonChunk, roomOverlapsHome, stampChunkRadius } from './dungeonStamp.ts';
import { HEARTH_RADIUS, HUB_PAD } from './homeAnchor.ts';
import { HUB_BUILDINGS } from './hubLayout.ts';

const hashed = (cx, cz) => { const h = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453; return h - Math.floor(h) < 0.025; };
/** Block by block: does the room in this chunk stand under the Hearth or a building? */
const underHome = (cx, cz) => {
  for (let x = cx * 16 + 8 - DUNGEON_HALF_EXTENT; x <= cx * 16 + 8 + DUNGEON_HALF_EXTENT; x++) for (let z = cz * 16 + 8 - DUNGEON_HALF_EXTENT; z <= cz * 16 + 8 + DUNGEON_HALF_EXTENT; z++) {
    if (Math.max(Math.abs(x), Math.abs(z)) <= HEARTH_RADIUS || HUB_BUILDINGS.some(({ pos }) => Math.max(Math.abs(x - pos[0]), Math.abs(z - pos[1])) <= HUB_PAD)) return true;
  }
  return false;
};
const near = (cx, cz) => { const out = []; for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) if (hashed(a, b) && !underHome(a, b)) out.push([a, b]); return out; };

describe('the dungeon rooms', () => {
  it('stand where they always did, and none under home', () => {
    let rooms = 0;
    for (let cx = -64; cx < 64; cx++) for (let cz = -64; cz < 64; cz++) {
      const want = hashed(cx, cz) && !(Math.abs(cx) < 5 && Math.abs(cz) < 5 && underHome(cx, cz));
      if (isDungeonChunk(cx, cz) !== want) throw new Error(`chunk ${cx}, ${cz}`);
      if (want) rooms++;
    }
    expect(rooms).toBeGreaterThan(200);
    expect([hashed(0, 0), isDungeonChunk(0, 0)], 'the one the hash puts under the Hearth').toEqual([true, false]);
    for (let cx = -4; cx <= 4; cx++) for (let cz = -4; cz <= 4; cz++) expect(roomOverlapsHome(cx, cz), `${cx}, ${cz}`).toBe(underHome(cx, cz));
    expect([46, 47].map((edge) => roomOverlapsHome(2, 2, [{ pos: [edge + HUB_PAD, 40] }])), 'a pad farther out').toEqual([true, false]);
  });

  it('are found from their own chunk and the ones round it, the nearest first, and nowhere else', () => {
    let found = 0;
    for (let cx = -30; cx < 30; cx++) for (let cz = -30; cz < 30; cz++) {
      const x = cx * 16 + 4, z = cz * 16 + 4, far = ([a, b]) => Math.hypot(a * 16 + 8.5 - x, b * 16 + 8.5 - z);
      const [best] = near(cx, cz).sort((a, b) => far(a) - far(b));
      const site = dungeonSiteNear(x, z);
      if (!best) { expect(site).toBeNull(); continue; }
      expect(Math.hypot(site.x - x, site.z - z)).toBeCloseTo(far(best), 9);
      expect([site.x, site.z]).toEqual([site.cx * 16 + 8.5, site.cz * 16 + 8.5]);
      found++;
    }
    expect(found).toBeGreaterThan(200);
  });
});

it('a stamp reaches as many chunks out as its blocks do, whatever its size and place', () => {
  for (const half of [0, 1, 6, 7, 8, 13, 24, 40]) for (const centre of [0, 2, 8, 14, 15]) {
    expect(stampChunkRadius(half, 16, centre), `${half} round ${centre}`).toBe(Math.max(...[centre - half, centre + half].map((x) => Math.abs(Math.floor(x / 16)))));
  }
  expect(blueprintHalfExtent([[3, 99, -6, 1], [-2, 0, 1, 1]])).toBe(6);
});
