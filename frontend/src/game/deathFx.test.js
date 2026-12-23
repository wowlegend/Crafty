import { describe, it, expect } from 'vitest';
import { dissolvePose, DEATH_DISSOLVE_MS, DEATH_FALL_MS } from './deathFx.js';

describe('a corpse', () => {
  it('stands whole as it is struck, lies whole once it has fallen, and is gone at the end', () => {
    expect(dissolvePose(0)).toEqual({ scale: 1, tip: 0 });
    const fallen = dissolvePose(DEATH_FALL_MS / DEATH_DISSOLVE_MS);
    expect(fallen.scale).toBe(1);
    expect(fallen.tip).toBeCloseTo(Math.PI / 2, 6);
    expect(dissolvePose(1).scale).toBeCloseTo(0);
  });
  it('holds its ends outside the window', () => {
    expect(dissolvePose(-0.5).scale).toBe(1);
    expect(dissolvePose(2).scale).toBe(0);
  });
  it('lies long enough to be seen and not so long that it clutters the fight', () => {
    expect(DEATH_DISSOLVE_MS - DEATH_FALL_MS).toBeGreaterThan(300);
    expect(DEATH_DISSOLVE_MS).toBeLessThan(2500);
  });
});
