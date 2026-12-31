import { expect, it } from 'vitest';
import { CYCLE_UNITS } from '../game/dayNight.ts';
import { starfallAt } from './starfall.ts';

it('comes on the second night of a world and every seventh from there, by night alone', () => {
  const nights = Array.from({ length: 10 }, (_, day) => starfallAt((day + 0.75) * CYCLE_UNITS, false));
  expect(nights).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 1, 0]);
  expect(starfallAt(1.25 * CYCLE_UNITS, false)).toBe(0);
  expect(starfallAt(1.52 * CYCLE_UNITS, false)).toBe(0);
  expect(starfallAt(1.97 * CYCLE_UNITS, false)).toBe(0);
  expect(starfallAt(NaN, true)).toBe(0);
});
