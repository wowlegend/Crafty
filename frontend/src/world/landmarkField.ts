// landmarkField.js: which landmarks stand in sight of the player (pure; LandmarkField.jsx draws what this returns).
//
// A chunk is loaded only some 70 m out, so a landmark drawn with its chunk would leave the horizon bare and pop in a
// stone's throw away. Every landmark in reach is drawn here instead, near or far.
//
// Not every one carries to the horizon: landmarks stand about 150 m apart (landmarks.js), and all of them in sight at
// once would be a field of towers, not a few places to head for. So:
// - the GREAT landmark of each GREAT_CELL square (the one standing highest), a relit shrine, and the Blight Heart's lair
//   carry to FAR_REACH, as BotW's towers do, and a great one is built to a great design (landmarkDesigns.js);
// - every other landmark carries to NEAR_REACH, which is still well past the loaded chunks.
// Each fades over the last stretch of its reach (`fade` 1 to 0), so none appears whole at the edge of it.
import { landmarkAt, type Landmark } from './shrines.ts';
import { greater, isLandmarkChunk } from './landmarks.ts';
import { CARVED } from './worldSeed.ts';
import { getClimateSeed, surfaceBlockAt } from './climate.ts';
import { blightHeartSite } from './blightHeart.ts';
import type { BiomeName } from './biomeTable.ts';
import { GREAT_CELL } from './landmarkGrade.ts';
import { landmarkKind, landmarkYaw, siteHash, placedLandmarks, BONES_M, LOFTS_M, WATCH_M, type LandmarkKind } from './landmarkDesigns.ts';

export { GREAT_CELL };

const CHUNK = 16;
const LAIR = blightHeartSite();
export const NEAR_REACH = 360;
export const NEAR_FADE = 60;
export const FAR_REACH = 2400;
export const FAR_FADE = 450;

const greatCache = new Map<string, Landmark | null>();
let greatSeed: number | null = null;

/**
 * The great landmark of great cell (gx, gz): of the landmarks in its GREAT_CELL x GREAT_CELL chunks, the one whose ground
 * stands highest (the one a traveller sees first; landmarks.ts `greater`), or null for a cell with none on land. Cached per cell and seed.
 */
export function greatLandmarkOf(gx: number, gz: number): Landmark | null {
  const seed = getClimateSeed();
  if (seed !== greatSeed) { greatCache.clear(); greatSeed = seed; }
  const key = `${gx}_${gz}`;
  let best = greatCache.get(key);
  if (best !== undefined) return best;
  best = null;
  const cx0 = gx * GREAT_CELL, cz0 = gz * GREAT_CELL;
  for (let cz = cz0; cz < cz0 + GREAT_CELL; cz++) {
    for (let cx = cx0; cx < cx0 + GREAT_CELL; cx++) {
      if (!isLandmarkChunk(cx, cz)) continue;
      const site = landmarkAt(cx, cz);
      if (site && (!best || greater(site, best, seed >= CARVED))) best = site;
    }
  }
  greatCache.set(key, best);
  return best;
}

/** @internal Whether a landmark is its cell's great one (it carries to FAR_REACH); the tests ask it. */
export function isGreatLandmark(site: Landmark) {
  const g = greatLandmarkOf(Math.floor(site.cx / GREAT_CELL), Math.floor(site.cz / GREAT_CELL));
  return !!g && g.cx === site.cx && g.cz === site.cz;
}

/** 1 inside `reach - band`, 0 at and past `reach`, linear between. */
export function reachFade(dist: number, reach: number, band: number) {
  return Math.max(0, Math.min(1, (reach - dist) / band));
}

/** What a great ruin close to home is: the nearest of all the knight, the next the hill in the air (landmarkDesigns.ts WATCH_M, LOFTS_M). */
function nearHome(site: Landmark) {
  const off = Math.hypot(site.worldX, site.worldZ), n = Math.ceil(off / (CHUNK * GREAT_CELL));
  if (off >= LOFTS_M) return null;
  let nearest = Infinity, nearer = 0;
  for (let gz = -n; gz < n; gz++) for (let gx = -n; gx < n; gx++) {
    const g = greatLandmarkOf(gx, gz), d = g && g.type !== 0 ? Math.hypot(g.worldX, g.worldZ) : Infinity;
    if (d < off) { nearer++; nearest = Math.min(nearest, d); }
  }
  if (nearer === 0) return off < WATCH_M ? 'guardian' : 'loft';
  return nearer === 1 && nearest < WATCH_M ? 'loft' : null;
}

/** How a landmark stands: its design, its turn, the drawn ground at its middle and the land it is on. */
interface Standing { kind: LandmarkKind; yaw: number; y: number; biome: BiomeName }
const standing = new Map<string, Standing>();
let standingSeed: number | null = null;
/** How a landmark site stands. Cached per seed. */
export function landmarkStanding(site: Landmark): Standing {
  const seed = getClimateSeed();
  if (seed !== standingSeed) { standing.clear(); standingSeed = seed; }
  const key = `${site.cx}_${site.cz}`;
  let s = standing.get(key);
  if (!s) {
    const great = isGreatLandmark(site);
    const { biome } = surfaceBlockAt(site.worldX, site.worldZ);
    const shrine = site.type === 0 ? null : shrineBeside(site);
    const kind = landmarkKind(site, great, biome, !!shrine, Math.hypot(site.worldX - LAIR.x, site.worldZ - LAIR.z) < BONES_M, great && site.type !== 0 ? nearHome(site) : null);
    s = { kind, biome, y: groundUnder(site.worldX, site.worldZ), yaw: kind === 'gate' && shrine ? Math.atan2(site.worldX - shrine.worldX, site.worldZ - shrine.worldZ) : landmarkYaw(site.worldX, site.worldZ, great ? siteHash(site.cx, site.cz, 53) : 0.5) };
    standing.set(key, s);
  }
  return s;
}

// The smooth ground is drawn half a cell over its height field (world/smoothChunk.js).
const DRAWN = 0.5;
/** The drawn ground at a landmark's middle: the land is level round it (world/landmarkGrade.js). */
const groundUnder = (x: number, z: number) => surfaceBlockAt(x, z).groundY + DRAWN;

/** The shrine within 40 m of a site, or null: a gate stands across the way to it. */
function shrineBeside(site: Landmark) {
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const s = dx || dz ? landmarkAt(site.cx + dx, site.cz + dz) : null;
      if (s && s.type === 0) return s;
    }
  }
  return null;
}

const greatCells = (at: number) => Math.floor(at / (CHUNK * GREAT_CELL)), GREAT_REACH = Math.ceil(FAR_REACH / (CHUNK * GREAT_CELL));
/** Whether every great landmark in sight of (px, pz) is found. A call looks for `ms` at most: all of them at once are half a second. */
export function greatOnesFound(px: number, pz: number, ms: number, now = () => performance.now()) {
  const until = now() + ms, seed = getClimateSeed(), pgx = greatCells(px), pgz = greatCells(pz);
  for (let gz = pgz - GREAT_REACH; gz <= pgz + GREAT_REACH; gz++) for (let gx = pgx - GREAT_REACH; gx <= pgx + GREAT_REACH; gx++) {
    if (seed === greatSeed && greatCache.has(`${gx}_${gz}`)) continue;
    if (now() >= until) return false;
    greatLandmarkOf(gx, gz);
  }
  return true;
}

/** A landmark as it is drawn: `fade` 0 to 1. */
export interface Mark extends Standing { key: string; x: number; z: number; lit: boolean; fade: number; /** It is the one the player is being led to (render/LandmarkModels.jsx sets it). */ guide?: boolean }
/**
 * The landmarks in sight of a player at (px, pz), each once, fade > 0. `lit` lists relit shrines by chunk key
 * `${cx}_${cz}`; `guide` is the one the player is being led to, which carries to the horizon too.
 */
export function landmarksInSight(px: number, pz: number, lit: readonly string[] = [], guide: string | null = null) {
  const out: Mark[] = [];
  const seen = new Set<string>();
  const add = (site: Landmark, far: boolean) => {
    const key = `${site.cx}_${site.cz}`;
    if (seen.has(key)) return;
    const isLit = lit.includes(key);
    const dist = Math.hypot(site.worldX - px, site.worldZ - pz);
    const fade = far ? reachFade(dist, FAR_REACH, FAR_FADE) : reachFade(dist, NEAR_REACH, NEAR_FADE);
    if (fade <= 0) return;
    seen.add(key);
    out.push({ key, ...landmarkStanding(site), x: site.worldX, z: site.worldZ, lit: isLit && site.type === 0, fade });
  };
  // The great ones first, then every lit shrine, then the near ones: a site is taken once, at its longest reach.
  const pgx = greatCells(px), pgz = greatCells(pz), cells = GREAT_REACH;
  for (let gz = pgz - cells; gz <= pgz + cells; gz++) {
    for (let gx = pgx - cells; gx <= pgx + cells; gx++) {
      const g = greatLandmarkOf(gx, gz);
      if (g) add(g, true);
    }
  }
  for (const key of guide ? [guide, ...lit] : lit) {
    const m = /^(-?\d+)_(-?\d+)$/.exec(key);
    const site = m ? landmarkAt(Number(m[1]), Number(m[2])) : null;
    if (site) add(site, true);
  }
  const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
  const r = Math.ceil(NEAR_REACH / CHUNK) + 1;
  for (let cz = pcz - r; cz <= pcz + r; cz++) {
    for (let cx = pcx - r; cx <= pcx + r; cx++) {
      if (!isLandmarkChunk(cx, cz)) continue;
      const site = landmarkAt(cx, cz);
      if (site) add(site, false);
    }
  }
  const bh = blightHeartSite();
  const ground = surfaceBlockAt(bh.x, bh.z);
  if (!ground.isWater) {
    const fade = reachFade(Math.hypot(bh.x - px, bh.z - pz), FAR_REACH, FAR_FADE);
    if (fade > 0) out.push({ key: 'blight-heart', kind: 'lair', x: bh.x, z: bh.z, y: ground.groundY + DRAWN, yaw: landmarkYaw(bh.x, bh.z, 0.5), biome: ground.biome, lit: false, fade });
  }
  for (const p of placedLandmarks()) {
    const dist = Math.hypot(p.x - px, p.z - pz);
    const fade = p.far ? reachFade(dist, FAR_REACH, FAR_FADE) : reachFade(dist, NEAR_REACH, NEAR_FADE);
    if (fade > 0) out.push({ y: groundUnder(p.x, p.z), biome: surfaceBlockAt(p.x, p.z).biome, ...p, fade });
  }
  return out;
}
