import { describe, it, expect } from 'vitest';
import { FIRST_BLOOD_NIGHT, GAP, isBloodNight, bloodTonight, bloodMoonUp } from './bloodMoon.js';

const nights = (seed, upTo = 80) => Array.from({ length: upTo }, (_, i) => i + 1).filter((n) => isBloodNight(seed, n));

describe('the blood moon', () => {
  it('comes first on night 4 in every world, then 4 to 6 nights apart, and the same every time it is asked', () => {
    for (const seed of [0, 1, 7, 4242, -99, 2 ** 31]) {
      const up = nights(seed);
      expect(up[0]).toBe(FIRST_BLOOD_NIGHT);
      for (let i = 1; i < up.length; i++) {
        expect(up[i] - up[i - 1]).toBeGreaterThanOrEqual(GAP[0]);
        expect(up[i] - up[i - 1]).toBeLessThanOrEqual(GAP[1]);
      }
      expect(nights(seed)).toEqual(up);
    }
  });

  it('is not the same calendar in every world', () => {
    expect(new Set([1, 2, 3, 4, 5, 6].map((s) => nights(s).join())).size).toBeGreaterThan(1);
  });

  it('is told by day as the night that is coming, and is up only at night', () => {
    const day = { worldSeed: 1, nightCount: 3, isDay: true };
    expect(bloodTonight(day)).toBe(true);
    expect(bloodMoonUp(day)).toBe(false);
    expect(bloodMoonUp({ ...day, nightCount: 4, isDay: false })).toBe(true);
    expect(bloodTonight({ ...day, nightCount: 4 })).toBe(false); // the morning after: night 5 is coming
  });
});
