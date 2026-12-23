import { isLandmarkChunk, landmarkTypeAt, type LandmarkType } from './landmarks.ts';
import { surfaceBlockAt, continentAt, getClimateSeed } from './climate.ts';
import { LANDMARK_MIN_SURFACE_Y, LAIR_CLEAR_M, onStrand } from './landmarkGrade.ts';
import { blightHeartSite } from './blightHeart.ts';
import { seaClearHere } from '../sea/seaClear.ts';

const CHUNK = 16;

/** A landmark that stands: its chunk, the middle of it, and the ground there. */
export interface Landmark { cx: number; cz: number; worldX: number; worldZ: number; type: LandmarkType; surfaceY: number }

// Landmark chunks come from a hash (landmarks.js) and the sea from the seed, so whether a hashed chunk really holds a
// landmark depends on the world. Keyed by chunk and cleared when the climate sampler changes seed; most chunks fail the
// hash and never reach it. FarBeacon asks for a 33x33 chunk window every frame.
const LAIR = blightHeartSite();
const siteCache = new Map<string, Landmark | null>();
let siteCacheSeed: number | null = null;

/**
 * THE landmark that exists in chunk (cx, cz), or null. A hashed chunk holds one only on land (the climate sampler's
 * column at the chunk centre), off the strand, never on the pirate sea's shore or islands, and none in the Blight Heart's
 * lair. What draws landmarks draws exactly these, and the finders below lead to exactly these.
 */
export function landmarkAt(cx: number, cz: number): Landmark | null {
  if (!isLandmarkChunk(cx, cz)) return null;
  if (Math.hypot(cx * CHUNK + CHUNK / 2 - LAIR.x, cz * CHUNK + CHUNK / 2 - LAIR.z) < LAIR_CLEAR_M) return null;
  const seed = getClimateSeed();
  if (seed !== siteCacheSeed) { siteCache.clear(); siteCacheSeed = seed; }
  const key = `${cx}_${cz}`;
  let site = siteCache.get(key);
  if (site === undefined) {
    const worldX = cx * CHUNK + CHUNK / 2, worldZ = cz * CHUNK + CHUNK / 2;
    const { surfaceY, isWater } = surfaceBlockAt(worldX, worldZ);
    site = isWater || surfaceY < LANDMARK_MIN_SURFACE_Y || seaClearHere(worldX, worldZ) || onStrand(continentAt(worldX, worldZ)) ? null : { cx, cz, worldX, worldZ, type: landmarkTypeAt(cx, cz), surfaceY };
    siteCache.set(key, site);
  }
  return site;
}

/**
 * The nearest landmark of either kind within `maxChunks` of the player's chunk, or null. For what every landmark has, an
 * arch too: its reward chest, a good view for the title. What the player is SENT to is a shrine (nearestShrine). A call is
 * (2*maxChunks+1)^2 hash calls plus a cache lookup for each chunk that hashes as a landmark. `skip(key, site)`, when
 * given, passes over a landmark; its key is its chunk's `${cx}_${cz}`.
 */
export function nearestLandmark(playerX: number, playerZ: number, maxChunks = 8, skip: ((key: string, site: Landmark) => boolean) | null = null) {
  const pcx = Math.floor(playerX / CHUNK), pcz = Math.floor(playerZ / CHUNK);
  let best: Landmark & { dist: number } | null = null;
  for (let dz = -maxChunks; dz <= maxChunks; dz++) {
    for (let dx = -maxChunks; dx <= maxChunks; dx++) {
      const site = landmarkAt(pcx + dx, pcz + dz);
      if (!site || (skip && skip(`${site.cx}_${site.cz}`, site))) continue;
      const dist = Math.hypot(site.worldX - playerX, site.worldZ - playerZ);
      if (!best || dist < best.dist) best = { ...site, dist };
    }
  }
  return best;
}

/**
 * The nearest SHRINE, for whatever leads the player to one: the compass, the minimap, the beam, the objective, Pilgrimage.
 * A stone arch is not one: it holds no crystal and can never be lit, so a guide that led to it ended in nothing.
 * `skip(key)` passes over a shrine: one that is already lit.
 */
export const nearestShrine = (playerX: number, playerZ: number, maxChunks = 16, skip: ((key: string) => boolean) | null = null) =>
  nearestLandmark(playerX, playerZ, maxChunks, (key, site) => site.type !== 0 || !!skip?.(key));
