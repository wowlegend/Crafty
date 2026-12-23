// worldMint.ts — the seed of a new world: any world, as long as the whole story can be played in it.
//
// Home needs no check. Simplex noise is 0 at the origin under every seed, so the Hearth stands on land everywhere, with a
// coast never nearer than about 60 m, and the shrines and the Lost Pup's trail find their own ground. What a seed can spoil
// is the far end: the Blight Heart stands at one fixed place, which in a quarter of all worlds is sea, and now and then a
// mission finds nothing dry, or the pirate sea lies across the water from home. Those worlds are drawn again. Each test reads the continent alone, one noise call a sample,
// and rivers are left out on purpose: at most 28 m of water, a swim.
import { makeWorldNoise } from './worldNoise.js';
import { blightHeartSite } from './blightHeart.js';
import { landBeforeMissions } from './heightAt.js';
import { OCEAN_CONTINENT_THRESHOLD } from './oceanProfile.js';
import { DEFAULT_WORLD_SEED } from './worldSeed.js';
import { missionSites } from '../missions/sites.js';
import { seaPlace } from '../sea/seaColumn.js';
import { SEA_R } from '../sea/seaSite.js';

type Noise = (x: number, z: number) => number;
interface Spot { x: number; z: number }

/** heightAt.js computeHeight's continent, alone. */
export const continentAt = (noise2D: Noise, x: number, z: number): number => noise2D(x * 0.0011, z * 0.0011);

/** The continent at which a lowland column goes under the sea: part way down the shore ramp. */
const WET = OCEAN_CONTINENT_THRESHOLD - 0.07;
/** Round the lair, no shore within this many metres. */
const ARENA_M = 32;
const WALK_STEP = 16;
/** Of the straight walk from the Hearth to the lair, at most this share is sea. */
const WALK_WET_MAX = 0.25;
/** The way round on foot is looked for on a grid this coarse, this many cells past the site on each side. */
const GRID = 32, MARGIN = 10;

function arenaDry(noise2D: Noise, site: Spot): boolean {
  for (let i = 0; i <= 8; i++) {
    const a = (i * Math.PI) / 4, r = i === 8 ? 0 : ARENA_M;
    if (continentAt(noise2D, site.x + Math.cos(a) * r, site.z + Math.sin(a) * r) < OCEAN_CONTINENT_THRESHOLD) return false;
  }
  return true;
}

/** Whether a walker is stopped at (x, z): the world's sea, or the pirates'. */
const wetAt = (noise2D: Noise, sea: Spot, x: number, z: number) => continentAt(noise2D, x, z) < WET || Math.hypot(x - sea.x, z - sea.z) < SEA_R;

function wetShare(noise2D: Noise, sea: Spot, site: Spot): number {
  const steps = Math.ceil(Math.hypot(site.x, site.z) / WALK_STEP);
  let wet = 0;
  for (let i = 1; i <= steps; i++) if (wetAt(noise2D, sea, (site.x * i) / steps, (site.z * i) / steps)) wet++;
  return wet / steps;
}

/** Is there a way over land from the Hearth to the site? It goes for the site first, so an open road costs little. */
function landRoute(noise2D: Noise, sea: Spot, site: Spot): boolean {
  const tx = Math.round(site.x / GRID), tz = Math.round(site.z / GRID);
  const x0 = Math.min(0, tx) - MARGIN, z0 = Math.min(0, tz) - MARGIN;
  const w = Math.abs(tx) + 2 * MARGIN + 1, h = Math.abs(tz) + 2 * MARGIN + 1;
  const sx = Math.sign(tx) || 1, sz = Math.sign(tz) || 1;
  const steps = [[-sx, 0], [0, -sz], [sx, 0], [0, sz]] as const; // the last pushed is the first walked
  const seen = new Uint8Array(w * h);
  const stack: Array<readonly [number, number]> = [[0, 0]];
  seen[-x0 * h - z0] = 1;
  for (let at = stack.pop(); at; at = stack.pop()) {
    if (at[0] === tx && at[1] === tz) return true;
    for (const [dx, dz] of steps) {
      const nx = at[0] + dx, nz = at[1] + dz, i = nx - x0, j = nz - z0;
      if (i < 0 || j < 0 || i >= w || j >= h || seen[i * h + j]) continue;
      seen[i * h + j] = 1;
      if (!wetAt(noise2D, sea, nx * GRID, nz * GRID)) stack.push([nx, nz]);
    }
  }
  return false;
}

/** Can the whole story be played in the world of `seed`? */
export function isPlayableSeed(seed: number): boolean {
  const { noise2D } = makeWorldNoise(seed) as { noise2D: Noise };
  const lair = blightHeartSite() as Spot;
  if (!arenaDry(noise2D, lair)) return false;
  const landAt = landBeforeMissions(noise2D), sea = seaPlace(noise2D, landAt) as Spot & { wet: number };
  if (sea.wet > 0 || wetShare(noise2D, sea, lair) > WALK_WET_MAX || !landRoute(noise2D, sea, lair)) return false;
  const sites = missionSites(noise2D, landAt) as Record<string, { dry: boolean; afloat: boolean }>;
  return Object.values(sites).every((s) => s.dry || s.afloat);
}

/** A playable seed from `rng` ([0, 1)). Bounded, so a broken rng still starts a world. */
export function mintWorldSeed(rng: () => number = Math.random, playable: (seed: number) => boolean = isPlayableSeed): number {
  for (let i = 0; i < 64; i++) {
    const seed = Math.floor(rng() * 4294967296) >>> 0;
    if (seed !== DEFAULT_WORLD_SEED && playable(seed)) return seed;
  }
  return DEFAULT_WORLD_SEED;
}
