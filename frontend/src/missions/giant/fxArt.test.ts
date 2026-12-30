import { expect, it } from 'vitest';
import { workOf } from '../halls/quarry.ts';
import { fightSheet } from './fxArt.ts';

it('is there at once, empty, and painted when the worker has done with it', async () => {
  const sheet = fightSheet(), any = () => (sheet.image.data as Uint8Array).some((v) => v > 0);
  expect(any()).toBe(false);
  await workOf('giantSheet');
  expect(any()).toBe(true);
  expect(fightSheet()).toBe(sheet);
});
