import { describe, it, expect } from 'vitest';
import { HITSTOP, SHAKE_WEIGHT_MAX, addTrauma, decayTrauma, shakeOffset, traumaFromWeight } from './trauma';

describe('the shake of the camera', () => {
  it('blows add up and never pass all of it', () => {
    expect(addTrauma(0.2, 0.3)).toBeCloseTo(0.5, 6);
    expect(addTrauma(0.9, 0.5)).toBe(1);
  });

  it('a heavier blow shakes more, up to the heaviest there is', () => {
    const shaken = [0.4, 1, 1.6, 1.8].map(traumaFromWeight);
    for (let i = 1; i < shaken.length; i++) expect(shaken[i]).toBeGreaterThan(shaken[i - 1]);
    expect(traumaFromWeight(SHAKE_WEIGHT_MAX * 2)).toBe(1);
  });

  it('grows with the square, and leans the way the blow came', () => {
    expect(shakeOffset(0, 5, 1, 0, 0.5)).toEqual({ x: 0, y: 0, z: 0 });
    expect(shakeOffset(1, 5, 0, 0, 0.5).x / shakeOffset(0.5, 5, 0, 0, 0.5).x).toBeCloseTo(4, 4);
    expect(shakeOffset(0.8, 5, 1, 0, 0.5).x).toBeGreaterThan(shakeOffset(0.8, 5, -1, 0, 0.5).x);
  });

  it('dies away in the same time at any frame rate, and ends', () => {
    const after = (hz) => { let t = 1; for (let i = 0; i < hz / 5; i++) t = decayTrauma(t, 1 / hz); return t; };
    expect(after(120)).toBeCloseTo(after(60), 6);
    expect(after(30)).toBeCloseTo(after(60), 6);
    expect(decayTrauma(0.005, 1 / 60)).toBe(0);
  });

  it('the world stands still longer the heavier the blow', () => {
    const { light, heavy, crit, boss } = HITSTOP;
    expect([light, heavy, crit, boss]).toEqual([...new Set([light, heavy, crit, boss])].sort((a, b) => a - b));
  });
});
