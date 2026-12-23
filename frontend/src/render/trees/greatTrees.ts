// The great trees in sight, loaded or not. Here and not in world/climate.ts, which is boot code: planting is the lazy
// tree chunk's and the terrain worker's.
import { greatTreesNear } from '../../world/treePlanting.js';
import { columnSurface } from '../../world/columnSurface.js';
import { treeFelled } from '../../world/farEdits.ts';
import { treelessAt } from '../../world/treeless.js';
import { makeWorldNoise, vegRandom } from '../../world/worldNoise.js';

let world: { seed: number; noise2D: ReturnType<typeof makeWorldNoise>['noise2D']; hash: (a: number, b: number, salt: number) => number } | null = null;

/** Those within `reach` metres of (x, z) in the world seeded `seed`, as the forest takes them. */
export function greatTreesAround(seed: number, x: number, z: number, reach: number, edits: ReadonlyMap<string, number> | null = null) {
  if (world?.seed !== seed) world = { seed, noise2D: makeWorldNoise(seed).noise2D, hash: (a, b, salt) => vegRandom(seed, a, b, salt) };
  const { noise2D, hash } = world;
  return greatTreesNear(noise2D, hash, x, z, reach)
    .filter((t) => !treelessAt(noise2D, t.x, t.z)) // as the worker plants them: one in a shrine's stone was seen from afar and gone from near
    .filter((t) => !edits?.size || !treeFelled((ex, ey, ez) => edits.get(`${ex}_${ey}_${ez}`), 'great', hash(t.x, t.z, 2), t.x, columnSurface(noise2D, t.x, t.z).surfaceY, t.z))
    .map((t) => ({ x: t.x + 0.5, y: columnSurface(noise2D, t.x, t.z).groundY + 0.35, z: t.z + 0.5, seed: hash(t.x, t.z, 6) }));
}
