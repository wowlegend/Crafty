import { expect, it } from 'vitest';
import { seedClimate } from '../../src/world/climate.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { bogShore } from '../../src/world/farGround.ts';
import { farPoint } from '../../src/world/farLevels.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { CARVED } from '../../src/world/worldSeed.ts';

const SAND = 4;
// A swamp comes down to the water as it is, but a world made before that keeps its strip of sand (world/columnSurface.ts).
it.each([['an old world', 0, true], ['a world of today', CARVED, false]])('%s: a swamp\'s shore is made of the same from afar as from close by', (_, carved, beach) => {
  const seed = 12345 + carved, { noise2D } = makeWorldNoise(seed), shore = [];
  for (let x = -4000; x <= 4000 && shore.length < 60; x += 37) for (let z = -4000; z <= 4000; z += 37) {
    const { biome, surfaceY, surfaceBlock } = columnSurface(noise2D, x, z);
    if (biome.name === 'swamp' && surfaceY === SEA_LEVEL + 1) shore.push([surfaceBlock === SAND, farPoint(noise2D, x, z, 2, {}).wood > 0]);
  }
  expect(shore.length, 'SETUP: columns of it').toBeGreaterThan(20);
  expect(new Set(shore.map(String))).toEqual(new Set([`${beach},${!beach}`]));
  seedClimate(seed);
  bogShore.update({});
  expect(bogShore.value, 'and so says the far ground\'s paint').toBe(beach ? 0 : 1);
});
