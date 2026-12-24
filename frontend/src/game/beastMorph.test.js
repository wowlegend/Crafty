import { it, expect } from 'vitest';
import { burstFlash, morphEntrance } from './beastMorph.js';

it('a beast comes out small and in a flash, and a second later both are over', () => {
  const [born, grown] = [0, 1].map(morphEntrance), [lit, out] = [0.05, 1].map(burstFlash);
  expect(born.scale).toBeCloseTo(0.5, 6);
  expect(born.flash).toBe(1);
  expect(grown).toEqual({ scale: 1, flash: 0 });
  expect(lit.active && lit.scale > 0 && lit.opacity > 0).toBe(true);
  expect(out.active).toBe(false);
});
