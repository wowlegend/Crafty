// Day and night, and what a night brings.
import { describe, it, expect } from 'vitest';
import { crossedHalfCycle, isDayAtUnit, shouldAdvanceClock, gameTimeForTimeOfDay, siegeParams } from './dayNight.js';

describe('dayNight pure module', () => {
  describe('crossedHalfCycle(prev, next)', () => {
    it('crosses on a multi-step jump 580 -> 640 (skips exact 600)', () => {
      expect(crossedHalfCycle(580, 640)).toBe(true);
    });

    it('resume case: start 437, add 4 repeatedly -> crosses exactly once at the step landing >= 600', () => {
      let t = 437;
      let crossings = 0;
      let crossedAt = null;
      // Step until we are well past the boundary.
      while (t < 620) {
        const next = t + 4;
        if (crossedHalfCycle(t, next)) {
          crossings += 1;
          crossedAt = next;
        }
        t = next;
      }
      expect(crossings).toBe(1);
      // 437 + 4*k: lands on 597 (<600) then 601 (>=600) -> crossing step is 601.
      expect(crossedAt).toBe(601);
    });
  });

  describe('shouldAdvanceClock(guards)', () => {
    const ALL_PASS = { isWorldBuilt: true, active: true, isAlive: true };

    it('advances only when ALL guards pass', () => {
      expect(shouldAdvanceClock(ALL_PASS)).toBe(true);
    });

    it('pauses while the page is hidden (touch keeps the input gate up when the tab is switched away from)', () => {
      expect(shouldAdvanceClock({ ...ALL_PASS, hidden: true })).toBe(false);
      expect(shouldAdvanceClock({ ...ALL_PASS, hidden: false })).toBe(true);
    });
  });
});

describe('gameTimeForTimeOfDay — one origin, not two', () => {
  it('noon is DAY and midnight is NIGHT — what every caller already meant', () => {
    // Every probe in scripts/visual reads `setTimeOfDay(0.5) // midday`. It has to be day.
    expect(isDayAtUnit(gameTimeForTimeOfDay(0.5)), 'noon came out as night').toBe(true);
    expect(isDayAtUnit(gameTimeForTimeOfDay(0.0)), 'midnight came out as day').toBe(false);
  });

  it('daylight is a CONTIGUOUS arc centred on noon, not two disjoint pieces', () => {
    // A half-cycle offset would also satisfy the count above while putting daylight around midnight.
    const isDayAt = (f) => isDayAtUnit(gameTimeForTimeOfDay(f));
    expect(isDayAt(0.3) && isDayAt(0.5) && isDayAt(0.7)).toBe(true);
    expect(isDayAt(0.05) || isDayAt(0.95)).toBe(false);
  });
});

it('each night lived through presses harder, and so does the distance from home, to a limit', () => {
  expect(siegeParams(0)).toEqual({ maxMobs: 16, hostileChance: 0.7 });
  let last = siegeParams(0);
  for (const [n, z] of [[1, 0], [3, 0], [3, 2], [4, 3]]) {
    const now = siegeParams(n, z);
    expect(now.maxMobs, `${n}, ${z}`).toBeGreaterThan(last.maxMobs);
    expect(now.hostileChance, `${n}, ${z}`).toBeGreaterThan(last.hostileChance);
    last = now;
  }
  expect(siegeParams(100, 9)).toEqual({ maxMobs: 48, hostileChance: 0.98 });
});
