// The great trees in sight, loaded or not. Here and not in world/climate.ts, which is boot code: planting is the lazy
// tree chunk's and the terrain worker's.
import { greatTreesNear, titanSeed, titansNear, titanStands, treeSeed } from '../../world/treePlanting.js';
import { columnSurface } from '../../world/columnSurface.js';
import { treeFelled } from '../../world/farEdits.ts';
import { pupSiteKnown, seekPupSite } from '../../missions/pup/seek.ts';
import { cavesKnown } from '../../world/caves/where.ts';
import { lawAt } from '../../world/law.ts';
import { climateNoise, getClimateSeed } from '../../world/climate.ts';
import { treelessAt } from '../../world/treeless.js';
import { makeWorldNoise, vegRandom } from '../../world/worldNoise.js';

/** Where one stands, as the forest takes it, and the ground its trunk is rooted in. */
interface Great { x: number; y: number; z: number; seed: number; surfaceY: number }
let world: { seed: number; noise2D: ReturnType<typeof makeWorldNoise>['noise2D']; hash: (a: number, b: number, salt: number) => number; /** By its column, null for one that nobody planted. */ greats: Map<string, Great | null> } | null = null;
/** What is known of a world, its sea and its missions' places, is kept with its noise: the game's own noise has it all found. */
function worldOf(seed: number) {
  if (world?.seed !== seed) world = { seed, noise2D: seed === getClimateSeed() ? climateNoise() : makeWorldNoise(seed).noise2D, hash: (a, b, salt) => vegRandom(seed, a, b, salt), greats: new Map() };
  return world;
}

/** Whether greatTreesAround can answer at once. False starts the search it waits for, a few milliseconds at a time. */
export function greatTreesKnown(seed: number, x: number, z: number, reach: number) {
  const { noise2D } = worldOf(seed);
  if (pupSiteKnown(noise2D)) return cavesKnown(noise2D, x, z, reach);
  void seekPupSite(noise2D);
  return false;
}

/** Those within `reach` metres of (x, z) in the world seeded `seed`, as the forest takes them. */
export function greatTreesAround(seed: number, x: number, z: number, reach: number, edits: ReadonlyMap<string, number> | null = null) {
  const { noise2D, hash, greats } = worldOf(seed), out: Great[] = [];
  if (lawAt(noise2D) === 'caps') {
    // Under the great caps they are the tallest of the mushrooms (TREE_KIND.bigcap).
    for (const t of titansNear(hash, x, z, reach)) {
      const key = `${t.x}_${t.z}`;
      let titan = greats.get(key);
      if (titan === undefined) {
        const { groundY, surfaceY, surfaceBlock } = columnSurface(noise2D, t.x, t.z);
        greats.set(key, titan = titanStands(noise2D, t, surfaceBlock) && !treelessAt(noise2D, t.x, t.z) ? { x: t.x + 0.5, y: groundY + 0.35, z: t.z + 0.5, seed: titanSeed(hash, t.x, t.z), surfaceY } : null);
      }
      if (titan && !(edits?.size && treeFelled((ex, ey, ez) => edits.get(`${ex}_${ey}_${ez}`), 'bigcap', hash(t.x, t.z, 2), t.x, titan.surfaceY, t.z, titan.seed))) out.push(titan);
    }
    return out;
  }
  for (const t of greatTreesNear(noise2D, hash, x, z, reach)) {
    const key = `${t.x}_${t.z}`;
    let great = greats.get(key);
    if (great === undefined) {
      const { groundY, surfaceY } = columnSurface(noise2D, t.x, t.z);
      // As the worker plants them: one in a shrine's stone was seen from afar and gone from near.
      greats.set(key, great = treelessAt(noise2D, t.x, t.z) ? null : { x: t.x + 0.5, y: groundY + 0.35, z: t.z + 0.5, seed: treeSeed(hash, t.x, t.z), surfaceY });
    }
    if (great && !(edits?.size && treeFelled((ex, ey, ez) => edits.get(`${ex}_${ey}_${ez}`), 'great', hash(t.x, t.z, 2), t.x, great.surfaceY, t.z))) out.push(great);
  }
  return out;
}
