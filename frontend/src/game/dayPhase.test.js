// The map's dial: the sun above the horizon by day and the moon below it by night, and the warning before dusk.
import { it, expect } from 'vitest';
import { dayPhase, isDuskApproaching, cycleFraction } from './dayPhase.js';
import { isDayAtUnit } from './dayNight.js';

it('goes round once a day, dawn first, and reads a time before the first dawn', () => {
  expect([0, 300, 600, 900, 1200, -300].map(cycleFraction)).toEqual([0, 0.25, 0.5, 0.75, 0, 0.75]);
});

it('stands on its side of the horizon at every hour', () => {
  for (let t = 10; t < 2400; t += 20) {
    if (t % 600 === 0) continue;
    const up = Math.cos((dayPhase(t, isDayAtUnit(t)).markerAngleDeg * Math.PI) / 180);
    expect(up > 0, `at ${t}`).toBe(isDayAtUnit(t));
  }
});

it('warns in the last of the day and never at night', () => {
  expect([400, 500, 599, 1700].map((t) => isDuskApproaching(t, true))).toEqual([false, true, true, true]);
  expect(isDuskApproaching(599, false)).toBe(false);
});
