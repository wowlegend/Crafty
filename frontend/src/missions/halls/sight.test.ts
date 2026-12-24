import { expect, it } from 'vitest';
import { BLOCK_ID } from '../../world/blockIds.js';
import { bellPlan, BOWL_H, HALL_Z, HIGH } from '../bell/plan.ts';
import { mirrorPlan } from '../mirror/plan.ts';
import { outlook, seesOut } from './sight.ts';

it('an eye under the Sunken Bell sees no country, and one on its stair does', () => {
  const plan = bellPlan(), o = outlook(plan, BOWL_H + 1, [BLOCK_ID.sand, BLOCK_ID.crackstone]), out = (x: number, h: number, z: number) => seesOut(o, plan, x, h, z);
  expect(out(0.5, 1.7, HALL_Z + 0.5)).toBe(false);
  expect(out(-15, 7, HALL_Z)).toBe(false);
  expect(out(7, HIGH + 1.7, HALL_Z)).toBe(false);
  expect(out(0.5, BOWL_H + 1.7, 2.5)).toBe(true);
  expect(out(0.5, 40, 0)).toBe(true);
});
it('an eye deep in the Mirror Shrine sees no country, and one at its door does', () => {
  const plan = mirrorPlan(), o = outlook(plan, 0), out = (x: number, h: number, z: number) => seesOut(o, plan, x, h, z);
  expect(out(0.5, 1.7, 12)).toBe(true);
  expect(out(0.5, 1.7, 8)).toBe(true);
  expect(out(9.5, 1.7, -7)).toBe(false);
  expect(out(-9, 1.7, -14)).toBe(false);
  expect(out(17, 1.7, -7)).toBe(false);
});
