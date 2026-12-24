import { describe, it, expect } from 'vitest';
import { SLOWMO, slowMoScale, slowMoLost, slowMoAllowed, slowMoBlocksHitstop, dragonFalls } from './slowMo.js';

describe('slowMo', () => {
  it('scale: 1 before, the floor at the start, halfway at mid, 1 at the end', () => {
    expect(slowMoScale(999, 1000)).toBe(1);
    expect(slowMoScale(1000, 1000)).toBeCloseTo(0.15);
    expect(slowMoScale(1300, 1000)).toBeCloseTo(0.575);
    expect(slowMoScale(1600, 1000)).toBe(1);
    expect(slowMoScale(5000, 0)).toBe(1);
  });

  it('lost time is the integral of 1 - scale: 191.25 at mid, 255 for the full ramp', () => {
    expect(slowMoLost(1000, 1000)).toBe(0);
    expect(slowMoLost(1300, 1000)).toBeCloseTo(191.25);
    expect(slowMoLost(5000, 1000)).toBeCloseTo(255);
    let sum = 0;
    for (let t = 1000; t < 1600; t += 0.5) sum += (1 - slowMoScale(t + 0.25, 1000)) * 0.5;
    expect(sum).toBeCloseTo(slowMoLost(1600, 1000), 1);
  });

  it('at most one ramp per 10 s, none with the juice dial at 0', () => {
    expect(slowMoAllowed(15000, 6000, 1)).toBe(false);
    expect(slowMoAllowed(17000, 6000, 1)).toBe(true);
    expect(slowMoAllowed(17000, 6000, 0)).toBe(false);
    expect(slowMoAllowed(17000, 0, 1)).toBe(true);
  });

  it('a hitstop waits from the moment a ramp is scheduled until it ends', () => {
    expect(slowMoBlocksHitstop(900, 1000)).toBe(true);
    expect(slowMoBlocksHitstop(1599, 1000)).toBe(true);
    expect(slowMoBlocksHitstop(1000 + SLOWMO.ms, 1000)).toBe(false);
    expect(slowMoBlocksHitstop(900, 0)).toBe(false);
  });
});

describe('dragonFalls', () => {
  it('starts where it was slain and ends on the ground', () => {
    expect(dragonFalls(0)).toBe(0);
    expect(dragonFalls(SLOWMO.ms)).toBe(1);
    expect(dragonFalls(10 * SLOWMO.ms)).toBe(1);
    expect(dragonFalls(SLOWMO.ms / 2)).toBeGreaterThan(0.5);
  });
});
