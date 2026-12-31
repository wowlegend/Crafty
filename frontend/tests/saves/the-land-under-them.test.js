// What a save holds stands on land that is made anew at every visit: raise it and a house is buried, lower it and it hangs in the
// air, cut the caves another way and a home in one is rock. Everything the saves beside this one built stands on levelled ground,
// over the sea or in a mission, where a retune of the hills or the caves does not show. A change to these numbers moves
// the ground under every world there is: `savedLand` in world/settleLand.ts is how one land can change and an old world keep its own.
import { expect, it } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { CARVED } from '../../src/world/worldSeed.ts';
import { loadTerrainWorker, sendToWorker, workerVoxel } from '../_support/terrainWorker.js';

const SEED = 12345;
await loadTerrainWorker();

it('the open land is as high as it was, in a world from before the mountains were carved and in one since', () => {
  /** [x, z, how high in December 2026, and with the mountains carved] */
  const was = [
    [60, 40, 49, 49], [-70, 55, 44, 44], [95, -60, 42, 42], [180, 40, 53, 53], [240, 260, 52, 52], [0, 160, 47, 47], [330, -40, 60, 60], [-160, 320, 58, 58], [-180, 340, 47, 47],
    [520, 610, 49, 47], [900, -900, 60, 61], [2000, 1205, 172, 92], [2300, 1205, 146, 142],
  ];
  const [before, carved] = [SEED, SEED + CARVED].map((seed) => makeWorldNoise(seed).noise2D);
  expect(was.map(([x, z]) => [x, z, columnSurface(before, x, z).surfaceY, columnSurface(carved, x, z).surfaceY])).toEqual(was);
});

it('the rock under it is hollow where it was', () => {
  // Four chunks, four columns of each, from under the caves up to the air: the id of the block there, 0 for none.
  const chunks = [[2, -3], [2, 153], [-375, -375], [-16, 25]], up = [2, 5, 8, 28, 46, 50, 54, 59];
  sendToWorker('init', { seed: SEED, ground: 'smooth' });
  const made = chunks.map(([cx, cz]) => [0, 5, 10, 15].map((x) => up.map((y) => workerVoxel(cx * 16 + x, y, cz * 16 + ((x * 7) % 16)).toString(36)).join('')).join(' '));
  expect(made).toEqual([
    '03333310 33303200 33303100 03032000',
    '03303320 33033320 33333200 33333100',
    '33390000 33390000 00090000 33390000',
    '30033000 00035000 03333000 33335000',
  ]);
});
