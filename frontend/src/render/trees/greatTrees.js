// The great trees in sight, loaded or not. Here and not in world/climate.js, which is boot code: planting is the lazy
// tree chunk's and the terrain worker's.
import { greatTreesNear } from '../../world/treePlanting.ts';
import { columnSurface } from '../../world/columnSurface.ts';
import { makeWorldNoise, vegRandom } from '../../world/worldNoise.ts';

let world = null;

/** Those within `reach` metres of (x, z) in the world seeded `seed`, as the forest takes them: { x, y, z, seed }. */
export function greatTreesAround(seed, x, z, reach) {
  if (world?.seed !== seed) world = { seed, noise2D: makeWorldNoise(seed).noise2D, hash: (a, b, salt) => vegRandom(seed, a, b, salt) };
  const { noise2D, hash } = world;
  return greatTreesNear(noise2D, hash, x, z, reach)
    .map((t) => ({ x: t.x + 0.5, y: columnSurface(noise2D, t.x, t.z).groundY + 0.35, z: t.z + 0.5, seed: hash(t.x, t.z, 6) }));
}
