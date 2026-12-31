import { describe, expect, it } from 'vitest';
import { surfaceBlockAt } from './climate.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { bigIn, jellyIn, shoalIn } from './shoals.ts';

describe('shoals', () => {
  it('never swim out of the sea: not through the waves, the bed or the shore', () => {
    let some = 0;
    for (let i = -24; i < 24; i++) for (let j = -24; j < 24; j++) {
      const s = shoalIn(i, j, surfaceBlockAt, () => null);
      if (!s) continue;
      some++;
      expect(s.y + s.rise).toBeLessThan(SEA_LEVEL - 0.5);
      for (let k = 0; k < 16; k++) for (const r of [0.5, 1]) {
        const at = surfaceBlockAt(s.x + Math.cos(k) * s.wide * r, s.z + Math.sin(k) * s.wide * r);
        expect(at.isWater).toBe(true);
        expect(at.groundY).toBeLessThan(s.y);
      }
      expect(shoalIn(i, j, surfaceBlockAt, () => s.y)).toBe(null); // a hall built on that bed is dry inside
    }
    expect(some).toBeGreaterThan(40);
    const big = { manta: 0, turtle: 0 };
    for (let i = -24; i < 24; i++) for (let j = -24; j < 24; j++) {
      const s = bigIn(i, j, surfaceBlockAt, () => null);
      if (!s) continue;
      big[s.name]++;
      expect(s.y + s.rise).toBeLessThan(SEA_LEVEL - 1);
      for (let k = 0; k < 16; k++) expect(surfaceBlockAt(s.x + Math.cos(k) * s.wide, s.z + Math.sin(k) * s.wide).groundY).toBeLessThan(s.y - s.rise);
    }
    expect(Math.min(big.manta, big.turtle)).toBeGreaterThan(5);
    let jellies = 0;
    for (let i = -24; i < 24; i++) for (let j = -24; j < 24; j++) {
      const s = jellyIn(i, j, surfaceBlockAt, () => null);
      if (!s) continue;
      jellies++;
      expect(s.y + s.rise).toBeLessThan(SEA_LEVEL - 1);
      for (let k = 0; k < 16; k++) expect(surfaceBlockAt(s.x + Math.cos(k) * s.wide, s.z + Math.sin(k) * s.wide).groundY).toBeLessThan(s.y - s.rise - 1.5); // clear of what hangs from them
    }
    expect(jellies).toBeGreaterThan(20);
  });
});
