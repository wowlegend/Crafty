import { expect, it } from 'vitest';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { CARVED } from '../../src/world/worldSeed.ts';

// The ground of every world made since the mountains were carved, as world-seed-gates.test.js holds the one before. A save has only what was dug and built,
// so a height that moves here buries houses in those worlds or leaves them in the air: a change of the land that is meant is a new version of it, that the
// worlds there are do not get (world/worldSeed.ts CARVED), and never new numbers below.
const HEIGHTS = [ // what it is, x, z, the ground
  ['the valley round home', -87, 141, 49.62892584146287],
  ['a peak', -635, 769, 158.00199379885447],
  ['a peak far out', 2556, 444, 173.24756302489732],
  ['a flank', -538, 839, 111.71761306495289],
  ["a mountain's foot", -628, -774, 64.0352171137343],
  ['a foothill in the desert', 2053, 1586, 64.23097908928969],
  ['a pool of the marsh', 1195, 6021, 26.490369496567787],
  ['a hummock of the marsh', 1074, -1287, 30.289663642107207],
  ["a river's bed", 614, -1020, 25.5],
  ["a river's wall", -1252, -2706, 58.714536539937924],
  ['the floor of the sea', 307, 846, 26.60771079236824],
  ["a landmark's shelf", -2408, 1080, 92.15317121867656],
  ["the shelf's broken edge", -2368, 1080, 96.69378109378552],
];
it('the carved land of a world stands where it stood', () => {
  const { noise2D } = makeWorldNoise(12345 + CARVED);
  const moved = HEIGHTS.flatMap(([what, x, z, was]) => { const { groundY } = columnSurface(noise2D, x, z); return Math.abs(groundY - was) > 1e-6 ? [`${what} at ${x}, ${z}: ${groundY}, was ${was}`] : []; });
  expect(moved).toEqual([]);
});
