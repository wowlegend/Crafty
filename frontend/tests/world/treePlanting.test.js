// Where the world's trees stand (world/treePlanting.js), on real seeds.
import { describe, it, expect } from 'vitest';
import { plantChunk, greatTreesNear, groundRise, treeCells } from '../../src/world/treePlanting.js';
import { makeWorldNoise, vegRandom } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { hearthDistance, HEARTH_CLEAR } from '../../src/world/homeAnchor.js';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { isLandmarkChunk } from '../../src/world/landmarks.js';
import { PLANTED_KINDS } from '../../src/world/treeKinds.js';

const world = (seed) => {
  const { noise2D } = makeWorldNoise(seed);
  const hash = (x, z, salt) => vegRandom(seed, x, z, salt);
  const surfaceAt = (x, z) => { const s = columnSurface(noise2D, x, z); return { y: s.surfaceY, block: s.surfaceBlock }; };
  const plant = (cx, cz) => plantChunk({ noise2D, hash, cx, cz, surfaceAt });
  return { noise2D, hash, plant, all: (r) => { const out = []; for (let cz = -r; cz < r; cz++) for (let cx = -r; cx < r; cx++) out.push(...plant(cx, cz)); return out; } };
};

describe('the woods', () => {
  const w = world(12345), trees = w.all(12);

  it('grow many kinds, each a kind the view can draw, and none on the Hearth', () => {
    expect(trees.length).toBeGreaterThan(400);
    expect(new Set(trees.map((t) => t.kind)).size).toBeGreaterThan(7);
    for (const t of trees) {
      expect(PLANTED_KINDS).toContain(t.kind);
      expect(hearthDistance(t.x, t.z)).toBeGreaterThan(HEARTH_CLEAR);
    }
  });

  it('leave room between trunks, across chunk borders too', () => {
    const at = new Set(trees.map((t) => `${t.x},${t.z}`));
    for (const t of trees) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if ((dx || dz) && at.has(`${t.x + dx},${t.z + dz}`)) throw new Error(`two trees at ${t.x},${t.z}`);
    }
  });

  it('have closed hearts and open clearings: not an even scatter', () => {
    const count = new Map();
    for (const t of trees) { const k = `${Math.floor(t.x / 24)},${Math.floor(t.z / 24)}`; count.set(k, (count.get(k) ?? 0) + 1); }
    expect(Math.max(...count.values())).toBeGreaterThan(14);
  });

  it('keep clear of every shrine and arch', () => {
    // Two oaks and a pine stood in the plinth of the shrine at (40, -104), the first from home.
    let landmarks = 0;
    for (let cx = -24; cx <= 24; cx++) for (let cz = -24; cz <= 24; cz++) {
      if (!isLandmarkChunk(cx, cz)) continue;
      landmarks += 1;
      const x = cx * CHUNK_SIZE + 8, z = cz * CHUNK_SIZE + 8;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of w.plant(cx + i, cz + j)) {
        expect(Math.max(Math.abs(t.x - x), Math.abs(t.z - z)), `a ${t.kind} at (${t.x}, ${t.z}) by the landmark at (${x}, ${z})`).toBeGreaterThan(t.kind === 'great' ? 18 : 11);
      }
    }
    expect(landmarks, 'SETUP: no landmark near home').toBeGreaterThan(20);
  });

  it('keep off steep ground', () => {
    for (const t of trees.slice(0, 200)) if (t.kind !== 'great') expect(groundRise(w.noise2D, t.x, t.z)).toBeLessThan(3.5);
  });
});

describe('the great trees', () => {
  it.each([12345, 777, 4242, 99])('seed %i: one in sight of the Hearth, its whole trunk in its own chunk, nothing crowding it', (seed) => {
    const w = world(seed);
    const greats = greatTreesNear(w.noise2D, w.hash, 0, 0, 1200);
    const home = greats.filter((g) => Math.hypot(g.x, g.z) < 230);
    expect(home.length).toBe(1);
    const [g] = home, cx = Math.floor(g.x / CHUNK_SIZE), cz = Math.floor(g.z / CHUNK_SIZE);
    const planted = w.plant(cx, cz), great = planted.find((t) => t.kind === 'great');
    expect([great.x, great.z]).toEqual([g.x, g.z]);
    for (const t of planted) if (t !== great) expect(Math.hypot(t.x - g.x, t.z - g.z)).toBeGreaterThanOrEqual(18);
    for (const [dx, , dz] of treeCells('great', 0.9).trunk) {
      expect(Math.floor((g.x + dx) / CHUNK_SIZE)).toBe(cx);
      expect(Math.floor((g.z + dz) / CHUNK_SIZE)).toBe(cz);
    }
  });
});

describe('the cells a tree is', () => {
  it.each(PLANTED_KINDS)('%s: a trunk from the ground up, its leaves clear of a player walking under', (kind) => {
    for (const roll of [0, 0.5, 0.99]) {
      const { trunk, leaves } = treeCells(kind, roll);
      expect(trunk.some(([x, y, z]) => x === 0 && y === 1 && z === 0)).toBe(true);
      if (kind !== 'sapling') for (const [, y] of leaves) expect(y).toBeGreaterThan(2);
    }
  });
});
