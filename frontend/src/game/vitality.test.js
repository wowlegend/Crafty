import { describe, it, expect } from 'vitest';
import { isCalm, regenStep, CALM_REGEN_MS, REGEN_HP, REGEN_PERIOD_MS } from './vitality.js';

// HEALTH ON CALM (W3-A V2): flat until 4 s of world time with no hit and no threat near, then 3 HP every 0.5 s.
const calm = { engaged: false };

describe('isCalm: no engaged stance, and 4 s of world time since the last hit', () => {
  it('3.9 s after a hit is not calm; 4.1 s is', () => {
    expect(isCalm(calm, 1000, 1000 + 3900)).toBe(false);
    expect(isCalm(calm, 1000, 1000 + 4100)).toBe(true);
    expect(CALM_REGEN_MS).toBe(4000);
  });

  it('a second hit restarts the clock: 3 s after the first, its own 4 s start again', () => {
    const second = 1000 + 3000;
    expect(isCalm(calm, second, 1000 + 4100), 'the first hit\'s 4 s counted past the second hit').toBe(false);
    expect(isCalm(calm, second, second + 4000)).toBe(true);
  });

  it('an engaged stance is never calm, however long since a hit; no hit at all is calm', () => {
    expect(isCalm({ engaged: true }, 0, 1e9)).toBe(false);
    expect(isCalm({ engaged: true }, null, 1e9)).toBe(false);
    expect(isCalm(calm, null, 0)).toBe(true);
    expect(isCalm(undefined, null, 0)).toBe(true);
  });
});

describe('regenStep: 3 HP a step, never past the maximum, nothing for the dead', () => {
  it('gives 3, then the remainder, then nothing at full', () => {
    expect(regenStep({ isAlive: true, playerHealth: 50, maxHealth: 100 })).toBe(REGEN_HP);
    expect(regenStep({ isAlive: true, playerHealth: 99, maxHealth: 100 })).toBe(1);
    expect(regenStep({ isAlive: true, playerHealth: 100, maxHealth: 100 })).toBe(0);
  });

  it('a dead player (isAlive false, or at 0 health) gains nothing', () => {
    expect(regenStep({ isAlive: false, playerHealth: 50, maxHealth: 100 })).toBe(0);
    expect(regenStep({ isAlive: true, playerHealth: 0, maxHealth: 100 })).toBe(0);
  });

  it('the rate is 6 HP a second, over the 5 HP a second beat (d) asks for', () => {
    expect((REGEN_HP * 1000) / REGEN_PERIOD_MS).toBe(6);
  });
});
