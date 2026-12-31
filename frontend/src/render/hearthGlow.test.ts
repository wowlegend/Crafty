import { expect, test } from 'vitest';
import { lampsFollow, villageLamps } from './hearthGlow.ts';

const run = (burn: 0 | 1, seconds: number, world = 1) => { for (let t = 0; t < seconds; t += 0.1) lampsFollow(burn, 0.1, world); };
const at = () => [villageLamps.to, Math.round(villageLamps.front)];

test('the lanterns turn from the fire outward, turn back the way they came, and are out at once in a world that comes with its fire out', () => {
  run(1, 1);
  expect(at()).toEqual([1, 999]);
  run(0, 2.1);
  expect(at()[0]).toBe(0);
  expect(villageLamps.front).toBeGreaterThan(20);
  expect(villageLamps.front).toBeLessThan(30);
  lampsFollow(1, 0.1, 1);
  expect(villageLamps.to, 'those already out catch again from the furthest inward').toBe(0);
  run(1, 3);
  expect(at()).toEqual([1, 999]);
  lampsFollow(0, 0.1, 2);
  expect(at()).toEqual([0, 999]);
});
