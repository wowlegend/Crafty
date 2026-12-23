// landmarkField.js — which landmarks stand in sight of the player, and the boxes that draw them (pure; LandmarkField.jsx
// draws what this returns).
//
// A chunk is loaded only some 70 m out, so a landmark drawn with its chunk would leave the horizon bare and pop in a
// stone's throw away. Every landmark in reach is drawn here instead, from the one list of boxes it is made of
// (landmarkShapes.js), near or far, so the one on the skyline is the one you walk up to.
//
// Not every shrine carries to the horizon: landmarks stand about 150 m apart (landmarks.js), and all of them in sight at
// once would be a field of towers, not a few places to head for. So:
// - the GREAT landmark of each GREAT_CELL square (the one standing highest), a relit shrine, and the Blight Heart's
//   monolith carry to FAR_REACH, as BotW's towers do;
// - every other landmark carries to NEAR_REACH, which is still well past the loaded chunks.
// Each fades over the last stretch of its reach (`fade` 1 to 0), so none appears whole at the edge of it.
import { landmarkAt, type Landmark } from './shrines.ts';
import { isLandmarkChunk, type LandmarkType } from './landmarks.ts';
import { getClimateSeed, surfaceBlockAt } from './climate.ts';
import { blightHeartSite } from './blightHeart.ts';
import { landmarkBoxes, type LandmarkKind } from './landmarkShapes.ts';
import type { Rgb } from './biomeTable.ts';

const CHUNK = 16;
export const NEAR_REACH = 200;
export const NEAR_FADE = 70;
export const FAR_REACH = 2400;
export const FAR_FADE = 450;
/** Chunks on a side of the square that has one great landmark (768 m). */
export const GREAT_CELL = 48;

const greatCache = new Map<string, Landmark | null>();
let greatSeed: number | null = null;

/**
 * The great landmark of great cell (gx, gz): of the landmarks in its GREAT_CELL x GREAT_CELL chunks, the one whose ground
 * stands highest (the one a traveller sees first), or null for a cell with none on land. Cached per cell and seed.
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
      if (site && (!best || site.surfaceY > best.surfaceY)) best = site;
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

const kindOf = (type: LandmarkType) => (type === 0 ? 'shrine' : 'arch');

/** A landmark as it is drawn: `fade` 0 to 1. */
export interface Mark { key: string; kind: LandmarkKind; x: number; z: number; baseY: number; lit: boolean; fade: number }
/**
 * The landmarks in sight of a player at (px, pz), each once, fade > 0.
 * `lit` lists relit shrines by chunk key `${cx}_${cz}`.
 */
export function landmarksInSight(px: number, pz: number, lit: readonly string[] = []) {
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
    out.push({ key, kind: kindOf(site.type), x: site.worldX, z: site.worldZ, baseY: site.surfaceY, lit: isLit && site.type === 0, fade });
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
  for (const key of lit) {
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
    if (fade > 0) out.push({ key: 'blight-heart', kind: 'monolith', x: bh.x, z: bh.z, baseY: ground.surfaceY, lit: false, fade });
  }
  return out;
}

/** Floats a box takes in each buffer: 24 vertices (4 to a face, so each face has its own normal). */
export const BOX_VERTS = 24;

// The six faces of a unit box, flat: per face its normal (3), then its four corners (a sign per axis, 12),
// counter-clockwise from outside.
const FACES = new Int8Array([
  1, 0, 0, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1,
  -1, 0, 0, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1,
  0, 1, 0, -1, 1, 1, 1, 1, 1, 1, 1, -1, -1, 1, -1,
  0, -1, 0, -1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1,
  0, 0, 1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  0, 0, -1, 1, -1, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1,
]);

/** The index of `boxes` boxes laid out as fillLandmarkBoxes writes them: two triangles to a face. */
export function boxIndex(boxes: number) {
  const index = new Uint32Array(boxes * 36);
  let i = 0;
  for (let b = 0; b < boxes; b++) {
    for (let f = 0; f < 6; f++) {
      const v = b * BOX_VERTS + f * 4;
      index[i++] = v; index[i++] = v + 1; index[i++] = v + 2;
      index[i++] = v; index[i++] = v + 2; index[i++] = v + 3;
    }
  }
  return index;
}

/** One layer's vertices: colours are RGBA, 4 to a vertex. */
export interface BoxBuffers { positions: Float32Array; normals: Float32Array; colors: Float32Array }
/**
 * Writes the boxes of `marks` (landmarksInSight) into the two layers' buffers, up to each layer's capacity, and returns
 * how many boxes each holds. `toLinear(hex)` gives a colour's linear [r, g, b] (Three's Color, outside this module). A
 * box's alpha is its landmark's fade; a glow box's colour is scaled by its intensity. `capture` leaves out the lights
 * capture frames never drew.
 */
export function fillLandmarkBoxes(marks: readonly Mark[], body: BoxBuffers, glow: BoxBuffers, toLinear: (hex: string) => Rgb, capture = false) {
  const counts = { body: 0, glow: 0 };
  const cap = { body: body.positions.length / (BOX_VERTS * 3), glow: glow.positions.length / (BOX_VERTS * 3) };
  for (const m of marks) {
    for (const b of landmarkBoxes(m.kind, m.baseY, m.lit)) {
      if (b.glow && capture && !b.glowInCapture) continue;
      const layer = b.glow ? 'glow' : 'body';
      if (counts[layer] >= cap[layer]) continue;
      const out = b.glow ? glow : body;
      const [r, g, bl] = toLinear(b.color);
      const k = b.glow ? b.intensity : 1;
      const hx = b.size[0] / 2, hy = b.size[1] / 2, hz = b.size[2] / 2;
      const cx = m.x + b.position[0], cy = b.position[1], cz = m.z + b.position[2];
      let v = counts[layer] * BOX_VERTS;
      const P = out.positions, N = out.normals, C = out.colors;
      for (let f = 0; f < 90; f += 15) {
        for (let k4 = 3; k4 < 15; k4 += 3, v++) {
          P[v * 3] = cx + FACES[f + k4] * hx; P[v * 3 + 1] = cy + FACES[f + k4 + 1] * hy; P[v * 3 + 2] = cz + FACES[f + k4 + 2] * hz;
          N[v * 3] = FACES[f]; N[v * 3 + 1] = FACES[f + 1]; N[v * 3 + 2] = FACES[f + 2];
          C[v * 4] = r * k; C[v * 4 + 1] = g * k; C[v * 4 + 2] = bl * k; C[v * 4 + 3] = m.fade;
        }
      }
      counts[layer]++;
    }
  }
  return counts;
}
