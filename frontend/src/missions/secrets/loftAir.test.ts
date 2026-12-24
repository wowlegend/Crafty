import { expect, it } from 'vitest';
import { LOFT, carries, seesTurf, softAt } from './loftAir.ts';

const s = { key: 'x', kind: 'loft', x: 100, z: -40, y: 60, yaw: 1 } as const, at = (dx: number, up: number) => ({ x: s.x + dx, y: s.y + up, z: s.z });

it('the well lifts from its floor to over the turf and holds there, and beside it nothing is lifted but nothing falls hard', () => {
  for (let up = 0; up < LOFT.top; up += 2) expect(carries(s, at(1, up)), `${up} m up`).toBeGreaterThan(3);
  expect(carries(s, at(1, LOFT.top + 3.2))).toBeCloseTo(0.01, 1);
  expect(carries(s, at(1, LOFT.top + 5))).toBeLessThan(0);
  expect(carries(s, at(LOFT.well + 2, 10))).toBe(0);
  expect(softAt(s, at(30, 20))).toBeLessThan(8);
  expect(softAt(s, at(60, 20))).toBe(Infinity);
});

it('its meadow is drawn for whoever is on it, over it, near its top in the well or on a hillside across from it, and for nobody on the ground beneath', () => {
  expect([at(0, LOFT.top + 1.6), at(12, LOFT.top + 20), at(1, LOFT.top - 10), at(65, LOFT.top - 15)].map((eye) => seesTurf(s, eye))).toEqual([true, true, true, true]);
  expect([at(1, 1.6), at(25, 1.6), at(50, 1.6), at(90, LOFT.top)].map((eye) => seesTurf(s, eye))).toEqual([false, false, false, false]);
});
