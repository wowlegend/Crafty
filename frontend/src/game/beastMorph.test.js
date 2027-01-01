import { it, expect } from 'vitest';
import { bornLight, chargeLight, morphEntrance } from './beastMorph.ts';

it('the hero is all light when the beast comes, and the beast, small and all light at first, is itself a second later', () => {
  expect([0, 1].map(chargeLight)).toEqual([0, 1]);
  expect([0, 1].map(bornLight)).toEqual([1, 0]);
  expect(morphEntrance(0)).toBeCloseTo(0.5, 6);
  expect(morphEntrance(1)).toBe(1);
});
