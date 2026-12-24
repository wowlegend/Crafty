import { expect, test } from 'vitest';
import { TILE_N, tuftTexture } from './farTextures.ts';
import { TUFT_MEAN } from './farSward.ts';

test('tufts too fine to see leave a hill the colour it has with them', () => {
  const data = tuftTexture(), mean = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i++) mean[i & 3]! += data[i]! / 255 / (TILE_N * TILE_N);
  expect(mean[0]).toBeCloseTo(0.5, 1);
  expect(mean[1]).toBeCloseTo(0.5, 1);
  expect(Math.abs(mean[2]! - TUFT_MEAN[0])).toBeLessThan(0.02);
  expect(Math.abs(mean[3]! - TUFT_MEAN[1])).toBeLessThan(0.03);
});
