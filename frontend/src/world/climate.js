// Main-thread climate sampler (World — locomotion-audio interleave). Uses the SAME seeded noise
// (world/worldNoise.js) as terrain.worker.js so the main thread can know the player's biome/surface — for
// surface-keyed footstep audio, biome-ambient music, and landmark base-Y. The surface comes from the shared
// world/columnSurface.js, which reads world/heightAt.js computeHeight (single source — NO hand-copied mirror; this
// file's copy drifted once: it kept a stale, shallower base-height formula while the worker deepened its relief,
// mis-placing landmarks + mis-keying footstep/ambience).
import { isSeaColumn } from './oceanProfile.js';
import { columnSurface } from './columnSurface.js';
import { makeWorldNoise, vegRandom } from './worldNoise.js';
import { greatTreesNear } from './treePlanting.js';
import { DEFAULT_WORLD_SEED, resolveWorldSeed } from './worldSeed.js';

let climateSeed = DEFAULT_WORLD_SEED;
let noise2D = makeWorldNoise(climateSeed).noise2D;

/** The seed the sampler is on: a cache of anything it computed (shrines.js) is valid for this seed only. */
export function getClimateSeed() {
  return climateSeed;
}

/** Sample the world seeded `seed` from now on (the store calls this when a world loads). */
export function seedClimate(seed) {
  const s = resolveWorldSeed(seed);
  if (s === climateSeed) return;
  climateSeed = s;
  noise2D = makeWorldNoise(s).noise2D;
}

// The gen surface block at a world column (ignores player edits + the Hearth stamp — see the plan).
// The column comes from world/columnSurface.js, the same function the worker fills its voxels from (beach, rock and
// snow lines included). `n` rides along so the far field can find the tree line the worker used.
export function surfaceBlockAt(worldX, worldZ) {
  const { surfaceBlock, surfaceY, groundY, biome, n, river } = columnSurface(noise2D, worldX, worldZ);
  // biome: the far field colours by it; groundY: the continuous ground height it stands on; river: the far field draws a
  // river its coarse grid would step over (world/farField.js farColumn)
  return { surfaceBlock, surfaceY, groundY, isWater: isSeaColumn(surfaceY), biome: biome.name, n, river };
}

/**
 * Is a river's water within `radius` metres of the column (world/heightAt.js riverAt: its centre line's estimated
 * distance less its half width)? The ocean plane (render/Ocean.jsx) covers a river's water as it covers the sea's, and a
 * river is too narrow for the plane's ring of surface samples to be sure of meeting it.
 */
export function riverWaterWithin(worldX, worldZ, radius) {
  const { river } = columnSurface(noise2D, worldX, worldZ);
  // Any strength: a river's strength changes over tens of metres, so the water `radius` away can be full where this
  // column's is not, and the cost of a plane that turns out buried is only its draw.
  return river.strength > 0 && river.dist - river.halfWidth <= radius;
}

/**
 * What a foot at a world POSITION stands on. The worker generates whole columns at integer coordinates (worldX = chunk * 16
 * + x), so a position's answer is its column's, the floor of each axis. `surfaceBlockAt` at the float itself reads a
 * point no column has, and along the shore that point is on the other side of the sea line often enough to hear
 * (water-one-predicate-gates). Pass an unrounded position, the camera's: the store's playerPosition is rounded to whole
 * metres, and the rounded point is the next column over once the player is past a block's middle.
 */
export function surfaceBlockUnderfoot(worldX, worldZ) {
  return surfaceBlockAt(Math.floor(worldX), Math.floor(worldZ));
}

const FOOTSTEP_TYPE = { 1: 'grass', 2: 'dirt', 3: 'stone', 4: 'sand', 5: 'snow', 6: 'wood' };
export function footstepTypeAt(worldX, worldZ) {
  return FOOTSTEP_TYPE[surfaceBlockUnderfoot(worldX, worldZ).surfaceBlock] || 'grass';
}

const treeHash = (x, z, salt) => vegRandom(climateSeed, x, z, salt);
/** The great trees within `reach` metres, as the trees' field takes them: { x, y, z, seed }, whether their chunk is loaded or not. */
export function greatTreesAround(worldX, worldZ, reach) {
  return greatTreesNear(noise2D, treeHash, worldX, worldZ, reach)
    .map(({ x, z }) => ({ x: x + 0.5, y: columnSurface(noise2D, x, z).groundY + 0.35, z: z + 0.5, seed: treeHash(x, z, 6) }));
}
