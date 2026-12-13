import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  stampChunkRadius, blueprintHalfExtent, isDungeonChunk, dungeonSiteNear, roomOverlapsHome, DUNGEON_CENTRE_OFFSET, DUNGEON_FLOOR_Y,
  DUNGEON_HALF_EXTENT,
} from './dungeonStamp.js';
import { HEARTH_RADIUS, HUB_PAD } from './homeAnchor.js';
import { HUB_BUILDINGS } from './hubLayout.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHUNK = 16;
const CENTRE = 8;

// EIGHT OF NINE ITERATIONS COULD NOT WRITE A BLOCK.
//
// `stampStructures` swept a fixed +/-1 neighbourhood of candidate dungeon chunks and then discarded any
// block whose local coordinate fell outside 0..15. The dungeon is centred at local 8 with a half-extent
// of 6, so its footprint is local 2..14 — entirely inside its own chunk. Every generated chunk paid for
// nine candidates and could only ever be written by one.
//
// The finding proposed deleting the neighbour loop. That fixes today and breaks tomorrow: a larger
// blueprint would then clip silently at the seam, which is exactly how the cave automaton walled caves
// off at every 16-block boundary for months without anything failing. So the radius is derived from the
// footprint — and these are the cases that keep the derivation honest in BOTH directions.
describe('stampChunkRadius — how far a stamp actually reaches', () => {
  it('is ZERO for the current dungeon: half-extent 6 at centre 8 fits inside its chunk', () => {
    expect(stampChunkRadius(6, CHUNK, CENTRE)).toBe(0);
    // The footprint, stated so the reasoning is visible rather than implied by the number above.
    expect(CENTRE - 6).toBeGreaterThanOrEqual(0);
    expect(CENTRE + 6).toBeLessThanOrEqual(CHUNK - 1);
  });

  it('is ZERO right up to the boundary, and ONE the moment it is crossed', () => {
    // The off-by-one is the whole risk in a derivation like this. Half-extent 7 reaches local 1..15 —
    // still inside. Half-extent 8 reaches local 0..16, and 16 is the next chunk.
    expect(stampChunkRadius(7, CHUNK, CENTRE), 'a footprint that exactly fits was reported as overflowing').toBe(0);
    expect(stampChunkRadius(8, CHUNK, CENTRE), 'a footprint that crosses the seam was reported as fitting — it would clip').toBe(1);
  });

  it('grows with the footprint rather than saturating at one', () => {
    expect(stampChunkRadius(24, CHUNK, CENTRE)).toBe(2);
    expect(stampChunkRadius(40, CHUNK, CENTRE)).toBe(3);
  });

  it('handles an OFF-CENTRE structure, where the two sides overflow unequally', () => {
    // Centred at local 2, a half-extent of 6 hangs 4 blocks into the previous chunk while staying inside
    // on the far side. The radius has to cover the worse side, and a naive `hi > chunkSize` check misses
    // the negative one entirely.
    expect(stampChunkRadius(6, CHUNK, 2)).toBe(1);
    expect(stampChunkRadius(6, CHUNK, 14)).toBe(1);
    expect(stampChunkRadius(1, CHUNK, 0)).toBe(1);
  });

  it('a degenerate stamp reaches nowhere', () => {
    expect(stampChunkRadius(0, CHUNK, CENTRE)).toBe(0);
  });

  it('the derived radius really does cover every block the stamp writes', () => {
    // The property the number stands for, checked by brute force rather than by trusting the arithmetic:
    // for each case, every block of the footprint must land in a chunk within +/-r of the origin chunk.
    for (const halfExtent of [0, 1, 6, 7, 8, 13, 24, 40]) {
      for (const centre of [0, 2, 8, 14, 15]) {
        const r = stampChunkRadius(halfExtent, CHUNK, centre);
        for (const d of [-halfExtent, halfExtent]) {
          const abs = centre + d;                       // absolute coord, origin chunk at 0
          const chunk = Math.floor(abs / CHUNK);
          expect(Math.abs(chunk),
            `half-extent ${halfExtent} at centre ${centre} reaches chunk ${chunk}, outside the derived radius ${r}`,
          ).toBeLessThanOrEqual(r);
        }
      }
    }
  });
});

describe('blueprintHalfExtent — the input the radius is derived from', () => {
  it('takes the largest of |dx| and |dz|, ignoring dy', () => {
    // dy is deliberately excluded: chunks are full-height columns, so vertical extent never crosses a
    // chunk boundary in X/Z. Including it would inflate the radius and put the wasted iterations back.
    expect(blueprintHalfExtent([[3, 99, -6, 1], [-2, 0, 1, 1]])).toBe(6);
    expect(blueprintHalfExtent([[-9, 0, 2, 1]])).toBe(9);
  });

  it('is 0 for an empty or missing blueprint, so an uninitialised stamp reaches nowhere', () => {
    expect(blueprintHalfExtent([])).toBe(0);
    expect(blueprintHalfExtent(undefined)).toBe(0);
  });
});

describe('the worker uses the derivation rather than a hardcoded neighbourhood', () => {
  it('stampStructures loops over the derived radius', () => {
    // Structural by necessity: terrain.worker.js assigns `self.onmessage` at module scope, so vitest
    // cannot import it at all — which is precisely why this loop went unexamined for so long. Anchored
    // to the loop form, so a comment mentioning the radius cannot satisfy it.
    const src = readFileSync(resolve(HERE, 'terrain.worker.js'), 'utf8');
    expect(src, 'the stamp is back to a hardcoded neighbourhood').toMatch(/for \(let dcx = cx - r; dcx <= cx \+ r; dcx\+\+\)/);
    expect(src).toMatch(/for \(let dcz = cz - r; dcz <= cz \+ r; dcz\+\+\)/);
    expect(src, 'the radius is no longer derived from the blueprint').toMatch(
      /const r = stampChunkRadius\(blueprintHalfExtent\(DUNGEON_BLUEPRINT\), CHUNK_SIZE, DUNGEON_CENTRE_OFFSET\)/,
    );
    // And the centre offset is one constant shared by the derivation, the stamp and the main thread's room finder: the
    // worker imports it, with the room test and the floor, rather than declaring its own.
    expect(src, 'the worker no longer imports the room\'s shape from dungeonStamp.js').toMatch(
      /^import \{[^}]*\bisDungeonChunk\b[^}]*\bDUNGEON_CENTRE_OFFSET\b[^}]*\bDUNGEON_FLOOR_Y\b[^}]*\} from '\.\/dungeonStamp\.js';$/m,
    );
    expect(src, 'the worker declares its own copy of the room\'s shape again').not.toMatch(
      /^\s*(const|let|var|function)\s+(DUNGEON_CENTRE_OFFSET|DUNGEON_FLOOR_Y|isDungeonChunk)\b/m,
    );
    expect(src, 'the stamp no longer lays the floor one below the floor surface').toMatch(/const dCenterY = DUNGEON_FLOOR_Y - 1;/);
    expect((src.match(/dcx \* CHUNK_SIZE \+ 8/g) || []), 'a raw centre literal is back beside the constant').toEqual([]);
  });
});

// ONE ROOM TEST FOR THE WORKER AND THE MAIN THREAD (W3-A N9).
//
// The worker stamps a room where isDungeonChunk says and the guardians are placed where dungeonSiteNear says, from the
// same function. The oracle below is the formula as the worker carried it before the move, so a changed hash would move
// every room in every world without anything else failing.
describe('isDungeonChunk and dungeonSiteNear — where the rooms are', () => {
  const hashed = (dcx, dcz) => {
    const hash = Math.sin(dcx * 12.9898 + dcz * 78.233) * 43758.5453;
    return (hash - Math.floor(hash)) < 0.025;
  };
  // Home is checked here from the stamps' own numbers, not through roomOverlapsHome, so a wrong overlap test fails.
  const underHome = (dcx, dcz) => {
    const x = dcx * CHUNK + CENTRE;
    const z = dcz * CHUNK + CENTRE;
    for (let dx = -DUNGEON_HALF_EXTENT; dx <= DUNGEON_HALF_EXTENT; dx++) {
      for (let dz = -DUNGEON_HALF_EXTENT; dz <= DUNGEON_HALF_EXTENT; dz++) {
        const bx = x + dx;
        const bz = z + dz;
        if (Math.abs(bx) <= HEARTH_RADIUS && Math.abs(bz) <= HEARTH_RADIUS) return true;
        if (HUB_BUILDINGS.some((b) => Math.abs(bx - b.pos[0]) <= HUB_PAD && Math.abs(bz - b.pos[1]) <= HUB_PAD)) return true;
      }
    }
    return false;
  };
  const oracle = (dcx, dcz) => hashed(dcx, dcz) && !underHome(dcx, dcz);

  it('the hash puts a room at the origin, under the Hearth plinth, and isDungeonChunk refuses it', () => {
    expect(hashed(0, 0)).toBe(true);
    expect(underHome(0, 0)).toBe(true);
    expect(roomOverlapsHome(0, 0)).toBe(true);
    expect(isDungeonChunk(0, 0)).toBe(false);
    expect(dungeonSiteNear(8.5, 8.5, CHUNK)).toBeNull();
  });

  it('roomOverlapsHome agrees block by block with the Hearth and hub pad footprints', () => {
    for (let cx = -4; cx <= 4; cx++) {
      for (let cz = -4; cz <= 4; cz++) {
        expect(roomOverlapsHome(cx, cz), `chunk ${cx},${cz}`).toBe(underHome(cx, cz));
      }
    }
  });

  it('roomOverlapsHome rules out a room under a hub pad away from the plinth', () => {
    // Chunk 2,2's room spans 34..46; a building at 40,40 puts its pad inside it, one at 60,60 does not.
    expect(roomOverlapsHome(2, 2, [{ pos: [40, 40] }])).toBe(true);
    expect(roomOverlapsHome(2, 2, [{ pos: [60, 60] }])).toBe(false);
    expect(roomOverlapsHome(2, 2, [{ pos: [46 + HUB_PAD, 40] }])).toBe(true);
    expect(roomOverlapsHome(2, 2, [{ pos: [47 + HUB_PAD, 40] }])).toBe(false);
  });

  it('isDungeonChunk matches the worker\'s original formula, less the rooms under home, on a 128x128 chunk grid', () => {
    let rooms = 0;
    for (let cx = -64; cx < 64; cx++) {
      for (let cz = -64; cz < 64; cz++) {
        const want = oracle(cx, cz);
        if (isDungeonChunk(cx, cz) !== want) throw new Error(`chunk ${cx},${cz} disagrees with the original formula`);
        if (want) rooms++;
      }
    }
    // About 2.5% of 16384 chunks: enough rooms to make the agreement mean something.
    expect(rooms).toBeGreaterThan(200);
    expect(rooms).toBeLessThan(700);
  });

  it('the room\'s centre and floor are where the stamp puts them', () => {
    expect(DUNGEON_CENTRE_OFFSET).toBe(8);
    expect(DUNGEON_FLOOR_Y).toBe(13);
  });

  it('dungeonSiteNear finds the room whose chunk is within one, at the middle of its altar block', () => {
    let checked = 0;
    for (let cx = -40; cx < 40 && checked < 20; cx++) {
      for (let cz = -40; cz < 40 && checked < 20; cz++) {
        if (!oracle(cx, cz)) continue;
        const centre = { x: cx * CHUNK + CENTRE + 0.5, z: cz * CHUNK + CENTRE + 0.5 };
        // From the room itself, and from a point in the next chunk over on each side.
        for (const [ox, oz] of [[0, 0], [CHUNK, 0], [-CHUNK, 0], [0, CHUNK], [0, -CHUNK]]) {
          const site = dungeonSiteNear(centre.x + ox, centre.z + oz, CHUNK);
          expect(site, `no room found ${ox},${oz} from chunk ${cx},${cz}`).not.toBeNull();
          // A nearer room can win from the neighbour chunk; from the room itself it is always this one.
          if (ox === 0 && oz === 0) expect(site).toEqual({ x: centre.x, z: centre.z, cx, cz });
          expect(oracle(site.cx, site.cz)).toBe(true);
          expect(Math.abs(Math.floor((centre.x + ox) / CHUNK) - site.cx)).toBeLessThanOrEqual(1);
        }
        checked++;
      }
    }
    expect(checked).toBe(20);
  });

  it('dungeonSiteNear answers null where no chunk round the point holds a room', () => {
    let empties = 0;
    for (let cx = -30; cx < 30; cx++) {
      for (let cz = -30; cz < 30; cz++) {
        let any = false;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) any = any || oracle(cx + a, cz + b);
        if (any) continue;
        expect(dungeonSiteNear(cx * CHUNK + 4, cz * CHUNK + 4, CHUNK)).toBeNull();
        empties++;
      }
    }
    expect(empties).toBeGreaterThan(100);
  });
});
