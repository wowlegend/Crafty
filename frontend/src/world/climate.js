// Main-thread climate sampler (World — locomotion-audio interleave). Uses the SAME seeded noise
// (world/worldNoise.js) as terrain.worker.js so the main thread can know the player's biome/surface — for
// surface-keyed footstep audio, biome-ambient music, and landmark base-Y. The surface comes from the shared
// world/columnSurface.js, which reads world/heightAt.js computeHeight (single source — NO hand-copied mirror; this
// file's copy drifted once: it kept a stale, shallower base-height formula while the worker deepened its relief,
// mis-placing landmarks + mis-keying footstep/ambience).
import { isSeaColumn } from './oceanProfile.js';
import { columnSurface } from './columnSurface.js';
import { landBeforeMissions } from './heightAt.js';
import { onOpenSea } from '../sea/seaColumn.js';
import { makeWorldNoise } from './worldNoise.js';
import { DEFAULT_WORLD_SEED, resolveWorldSeed } from './worldSeed.js';

let climateSeed = DEFAULT_WORLD_SEED;
let noise2D = makeWorldNoise(climateSeed).noise2D;

/** The seed the sampler is on: a cache of anything it computed (shrines.js) is valid for this seed only. */
export function getClimateSeed() {
  return climateSeed;
}

/** The world's own noise, for what is placed by it (missions/ward.js). A re-seed gives another function. */
export const climateNoise = () => noise2D;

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

/** How far inland a column is (world/heightAt.js), about -1 to 1: under -0.35 the sea's shelf takes it. */
export const continentAt = (worldX, worldZ) => noise2D(worldX * 0.0011, worldZ * 0.0011);

// What the far field's rings draw over the pirate sea: water, its islands having meshes of their own (sea/farIsles.js).
const OPEN_WATER = Object.freeze({ surfaceBlock: 4, surfaceY: 8, groundY: 8, isWater: true, biome: 'jungle', n: 0.5, river: null });

/** surfaceBlockAt for the far field's rings (world/FarField.jsx). */
export function farSurfaceAt(worldX, worldZ) {
  return onOpenSea(noise2D, worldX, worldZ, landBeforeMissions(noise2D)) ? OPEN_WATER : surfaceBlockAt(worldX, worldZ);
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
