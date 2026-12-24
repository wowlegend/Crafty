import { describe, expect, it } from 'vitest';
import { SEA_LEVEL } from './oceanProfile.ts';
import { seedClimate, surfaceBlockAt } from './climate.ts';
import { sheetOf, sprayOf, torrentIn } from './torrents.ts';

const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
const find = (cx: number, cz: number, seed: number) => torrentIn(cx, cz, ground, seed);

describe('waterfalls', () => {
  const seed = 12345 + 0x100000000;
  seedClimate(seed);
  const falls = [[-3, 1], [0, 3], [-1, 2]].map(([x, z]) => find(x!, z!, seed)).filter((t) => t !== null);

  it('come down the cliffs a world has, and the same for everybody in it', () => {
    expect(falls.length).toBeGreaterThanOrEqual(2);
    expect(find(0, 3, seed)).toEqual(find(0, 3, seed));
  });

  it('never run uphill, never go under the rock, and end on the water', () => {
    for (const { strands, top } of falls) for (const way of strands) {
      expect(top).toBeGreaterThan(SEA_LEVEL + 30);
      way.forEach((p, i) => {
        if (i > 7) expect(p.y).toBeLessThan(way[i - 8]!.y + 0.5); // it may lie over a low sill
        expect(p.y).toBeGreaterThan(ground(p.x, p.z) - 1.7);
      });
      expect(way.at(-1)!.y).toBeCloseTo(SEA_LEVEL, 0);
    }
  });

  it('are drawn whole', () => {
    for (const t of falls) for (const g of [sheetOf(t, ground), sprayOf(t)]) for (const [, numbers] of g.data) expect(numbers.length > 0 && numbers.every(Number.isFinite)).toBe(true);
  });
});
