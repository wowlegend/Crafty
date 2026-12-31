import { expect, test } from 'vitest';
import { CYCLE_UNITS, HALF_CYCLE_UNITS } from '../../game/dayNight.ts';
import { LINGERS, nightOf, SHARE, SKY_CELL_M, starOf, starsLie, starsNear } from './starFalls.ts';

const flat = () => 60;
test('a night has its own stars, the same for everyone, each square with one at most', () => {
  let n = 0;
  for (let gx = -20; gx < 20; gx++) for (let gz = -20; gz < 20; gz++) {
    const s = starOf(12345, 4, gx, gz, flat);
    if (!s) continue;
    n++;
    expect(starOf(12345, 4, gx, gz, flat)).toEqual(s);
    expect([Math.floor(s.x / SKY_CELL_M), Math.floor(s.z / SKY_CELL_M)]).toEqual([gx, gz]);
    // It comes down after dusk, with more than half of the night left to reach it.
    expect(s.falls).toBeGreaterThan(4 * CYCLE_UNITS + HALF_CYCLE_UNITS);
    expect(s.ends - s.falls).toBeGreaterThan(HALF_CYCLE_UNITS / 2);
    expect(nightOf(s.falls)).toBe(4);
  }
  expect(n / 1600).toBeGreaterThan(SHARE - 0.05); expect(n / 1600).toBeLessThan(SHARE + 0.05);
  expect(starsNear(12345, 5, 0, 0, 900, flat)).not.toEqual(starsNear(12345, 4, 0, 0, 900, flat));
});
test('none lies where the land will not have it, and all in reach are told', () => {
  const west = (x: number) => (x < 0 ? 60 : null), all = starsNear(77, 9, 0, 0, 1500, west);
  expect(all.length).toBeGreaterThan(3);
  for (const s of all) { expect(s.x).toBeLessThan(0); expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(1500); }
});

test('they lie on into the morning, so that who ran for one all night is not a step too late', () => {
  const dawn = 5 * CYCLE_UNITS;
  expect([dawn - 1, dawn + LINGERS - 1].map((t) => [nightOf(t), starsLie(t)])).toEqual([[4, true], [4, true]]);
  expect([starsLie(dawn + LINGERS), starsLie(dawn + HALF_CYCLE_UNITS - 1), starsLie(dawn + HALF_CYCLE_UNITS)]).toEqual([false, false, true]);
  expect(nightOf(dawn + HALF_CYCLE_UNITS)).toBe(5);
});
