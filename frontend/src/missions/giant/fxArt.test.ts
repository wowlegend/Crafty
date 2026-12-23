// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { fightSheet, paintAhead } from './fxArt.ts';

it('is painted a little at a time, so that no frame on the way to the island pays for all of it', () => {
  let steps = 1;
  while (!paintAhead()) steps += 1;
  expect(steps).toBeGreaterThan(60);
  expect((fightSheet().image.data as Uint8Array).some((v) => v > 0)).toBe(true);
});
