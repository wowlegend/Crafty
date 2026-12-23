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
import { landmarkAt } from './shrines.js';
import { isLandmarkChunk } from './landmarks.js';
import { getClimateSeed, surfaceBlockAt } from './climate.js';
import { blightHeartSite } from './blightHeart.js';
import { GREAT_CELL } from './landmarkGrade.js';
import { landmarkKind, landmarkYaw, siteHash, placedLandmarks } from './landmarkDesigns.js';

export { GREAT_CELL };

const CHUNK = 16;
export const NEAR_REACH = 360;
export const NEAR_FADE = 60;
export const FAR_REACH = 2400;
export const FAR_FADE = 450;

const greatCache = new Map();
let greatSeed = null;

/**
 * The great landmark of great cell (gx, gz): of the landmarks in its GREAT_CELL x GREAT_CELL chunks, the one whose ground
 * stands highest (the one a traveller sees first), or null for a cell with none on land. Cached per cell and seed.
 */
export function greatLandmarkOf(gx, gz) {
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
      if (site && (!best || site.surfaceY > best.surfaceY)) best = site;
    }
  }
  greatCache.set(key, best);
  return best;
}

/** @internal Whether a landmark is its cell's great one (it carries to FAR_REACH); the tests ask it. */
export function isGreatLandmark(site) {
  const g = greatLandmarkOf(Math.floor(site.cx / GREAT_CELL), Math.floor(site.cz / GREAT_CELL));
  return !!g && g.cx === site.cx && g.cz === site.cz;
}

/** 1 inside `reach - band`, 0 at and past `reach`, linear between. */
export function reachFade(dist, reach, band) {
  return Math.max(0, Math.min(1, (reach - dist) / band));
}

const standing = new Map();
let standingSeed = null;
/** How a landmark site stands: { kind, yaw, y, biome }, with `y` the drawn ground at its middle. Cached per seed. */
export function landmarkStanding(site) {
  const seed = getClimateSeed();
  if (seed !== standingSeed) { standing.clear(); standingSeed = seed; }
  const key = `${site.cx}_${site.cz}`;
  let s = standing.get(key);
  if (!s) {
    const great = isGreatLandmark(site);
    const { biome } = surfaceBlockAt(site.worldX, site.worldZ);
    const shrine = site.type === 0 ? null : shrineBeside(site);
    const kind = landmarkKind(site, great, biome, !!shrine);
    s = { kind, biome, y: groundUnder(site.worldX, site.worldZ), yaw: kind === 'gate' && shrine ? Math.atan2(site.worldX - shrine.worldX, site.worldZ - shrine.worldZ) : landmarkYaw(site.worldX, site.worldZ, great ? siteHash(site.cx, site.cz, 53) : 0.5) };
    standing.set(key, s);
  }
  return s;
}

// The smooth ground is drawn half a cell over its height field (world/smoothChunk.js).
const DRAWN = 0.5;
/** The drawn ground at a landmark's middle: the land is level round it (world/landmarkGrade.js). */
const groundUnder = (x, z) => surfaceBlockAt(x, z).groundY + DRAWN;

/** The shrine within 40 m of a site, or null: a gate stands across the way to it. */
function shrineBeside(site) {
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const s = (dx || dz) && landmarkAt(site.cx + dx, site.cz + dz);
      if (s && s.type === 0) return s;
    }
  }
  return null;
}

/**
 * The landmarks in sight of a player at (px, pz): [{ key, kind, x, z, y, yaw, biome, lit, fade }], each once, fade > 0.
 * `lit` lists relit shrines by chunk key `${cx}_${cz}`; `guide` is the one the player is being led to, which carries to
 * the horizon too.
 */
export function landmarksInSight(px, pz, lit = [], guide = null) {
  const out = [];
  const seen = new Set();
  const add = (site, far) => {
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
  const pgx = Math.floor(px / (CHUNK * GREAT_CELL)), pgz = Math.floor(pz / (CHUNK * GREAT_CELL));
  const cells = Math.ceil(FAR_REACH / (CHUNK * GREAT_CELL));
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
