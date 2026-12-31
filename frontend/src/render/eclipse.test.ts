import { expect, it } from 'vitest';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND, isDayAtUnit } from '../game/dayNight.ts';
import { BITES_S, HALF_DARK_S, eclipseAt } from './eclipse.ts';

const noon = (day: number, seconds = 0) => (day + 0.25) * CYCLE_UNITS + seconds * GAME_UNITS_PER_SECOND;

it('stands before the sun at noon of the third day and every seventh from there, and on no other', () => {
  expect([0, 1, 2, 3, 8, 9, 16].map((day) => eclipseAt(noon(day), false).dark)).toEqual([0, 0, 1, 0, 0, 1, 1]);
  expect(eclipseAt(NaN, false).hides).toBe(0);
  expect(eclipseAt(-5, false).hides).toBe(0);
});

it('takes a growing bite, is dark as long as it says, and gives the sun back, all of it by day', () => {
  let last = 0, dark = 0;
  for (let s = -HALF_DARK_S - BITES_S - 1; s <= 0; s += 0.1) {
    const now = eclipseAt(noon(2, s), false);
    expect(now.hides).toBeGreaterThanOrEqual(last - 1e-9);
    expect(isDayAtUnit(noon(2, s))).toBe(true);
    if (now.hides === 1) dark += 0.1;
    last = now.hides;
  }
  expect(last).toBe(1);
  expect(dark).toBeCloseTo(HALF_DARK_S, 0);
  expect(eclipseAt(noon(2, 20), false).hides).toBeCloseTo(eclipseAt(noon(2, -20), false).hides, 6);
  expect(eclipseAt(noon(2, HALF_DARK_S + BITES_S + 0.1), false).hides).toBe(0);
});
