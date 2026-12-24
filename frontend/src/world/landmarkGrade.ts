// landmarkGrade.ts: the land under a landmark, eased level so it stands in the ground instead of over it. A great
// landmark stands on the highest ground of its square, a hilltop or a mountain's shoulder: without this its near side
// hung in the air and its far side was buried. Called for every column of the world by world/heightAt.js, so a chunk with
// no landmark near answers from one map lookup. Pure in the noise it is handed.
import { CHUNK_SIZE } from './chunkLayout.ts';
import { greater, isLandmarkChunk } from './landmarks.ts';
import { oceanGroundY, oceanBlend, baseForGround, isSeaColumn } from './oceanProfile.ts';
import { blocks } from './carve.ts';
import { wildness } from './wilds.ts';
import { isCarved } from './worldNoise.ts';
import type { LandColumn } from './heightAt.ts';
import type { Noise } from './worldNoise.ts';
import type { Flat, Point } from '../types/place.ts';

/** Chunks on a side of the square that has one great landmark (768 m). */
export const GREAT_CELL = 48;
/** A landmark stands on land at least this high: below it the tower would rise out of the seabed or the beach. */
export const LANDMARK_MIN_SURFACE_Y = 32;
/** Metres of level ground round a landmark's middle, and metres over which it eases to the land's own height. */
interface Pad { readonly flat: number; readonly blend: number }
export const LANDMARK_PAD: Readonly<Record<'small' | 'great' | 'lair', Pad>> = { small: { flat: 7.5, blend: 9 }, great: { flat: 27, blend: 34 }, lair: { flat: 40, blend: 34 } };
/** Within this of the Blight Heart no other landmark stands: its ring of glass is there. */
export const LAIR_CLEAR_M = 78;
const RIVER_BANK_M = 14;
const REACH_CHUNKS = Math.ceil((LANDMARK_PAD.great.flat + LANDMARK_PAD.great.blend + CHUNK_SIZE) / CHUNK_SIZE);

/** What the land answers without this easing. */
export interface Asker {
  raw(x: number, z: number): LandColumn;
  /** Whether the pirate sea keeps a place clear. */
  sea(x: number, z: number): boolean;
  /** How firmly a mission's ground holds a place, 0 to 1. */
  held(x: number, z: number): number;
}
interface Site extends Point { cx: number; cz: number; surfaceY: number }
interface Near extends Point { pad: Pad; size: number }
/** What one world's noise has been asked so far: by chunk and by great cell, and the ground under the Blight Heart. */
interface World { chunks: Map<number, Near[] | null>; cells: Map<number, Site | null>; lairY: number | null }
const worlds = new WeakMap<Noise, World>();

/**
 * The baseHeight of `column` at (x, z), eased toward each landmark's own ground near it. `lair` is the Blight Heart's place.
 */
export function landmarkGrade(noise2D: Noise, column: LandColumn, x: number, z: number, ask: Asker, lair: Flat) {
  let w = worlds.get(noise2D);
  if (!w) { w = { chunks: new Map(), cells: new Map(), lairY: null }; worlds.set(noise2D, w); }
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
  const key = cx * 1048576 + cz;
  let near = w.chunks.get(key);
  if (near === undefined) {
    near = sitesNear(w, cx, cz, ask, lair, isCarved(noise2D));
    if (w.chunks.size > 60000) w.chunks.clear();
    w.chunks.set(key, near);
  }
  if (near === null) return column.baseHeight;
  const free = 1 - ask.held(x, z);
  if (free <= 0) return column.baseHeight;
  const land = groundOf(column);
  // A river keeps its bed and its banks: the levelling fades out over the last metres to its water.
  const { river } = column;
  const dry = river.strength > 0 ? Math.min(1, Math.max(0, (river.dist - river.halfWidth - 2) / RIVER_BANK_M)) : 1;
  let best = 0;
  let out = land;
  // Among carved mountains its shelf has a broken edge, out of the rock on one side and over a buttress on the other.
  const wild = isCarved(noise2D) ? wildness(x, z) : 0, rough = wild === 0 ? 0 : wild * blocks(noise2D, x + 900, z - 400);
  // The nearest has the last word, so a landmark's own middle keeps exactly its height.
  for (const s of near) {
    const at = Math.hypot(x - s.x, z - s.z), d = at - rough * 0.32 * s.pad.blend * Math.min(1, Math.max(0, (at - s.pad.flat) / 12));
    const t = Math.min(1, Math.max(0, (s.pad.flat + s.pad.blend - d) / s.pad.blend));
    const k = t * t * (3 - 2 * t) * dry * free;
    if (k <= 0) continue;
    const own = Math.max(0, 1 - d / 4) * free;
    const share = Math.max(own, k * (1 - best));
    out += (s.y - out) * share + rough * Math.min(7, Math.abs(s.y - out) * 0.4) * 4 * k * (1 - k);
    best = Math.max(best, k);
  }
  if (best === 0) return column.baseHeight;
  // Along the shore the seabed is blended into a column after this (world/oceanProfile.js oceanGroundY), so what is
  // answered there is the height that blends to the ground wanted.
  return baseForGround(out, column.n, column.continent) ?? column.baseHeight;
}

/** The ground a column ends at: its height, or on the shore its height blended with the seabed's. */
const groundOf = ({ baseHeight, continent, n }: LandColumn) => oceanGroundY(baseHeight, n, continent);

/** Whether a place is on the strand, where the sea's shelf is taking the land down: nothing is built there. */
export const onStrand = (continent: number) => oceanBlend(continent) > 0.08;

function siteAt(cx: number, cz: number, ask: Asker, lair: Flat): Site | null {
  if (!isLandmarkChunk(cx, cz)) return null;
  const x = cx * CHUNK_SIZE + CHUNK_SIZE / 2, z = cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  if (Math.hypot(x - lair.x, z - lair.z) < LAIR_CLEAR_M) return null;
  if (ask.sea(x, z)) return null;
  const column = ask.raw(x, z);
  if (onStrand(column.continent)) return null;
  const y = groundOf(column);
  const surfaceY = Math.floor(y);
  return isSeaColumn(surfaceY) || surfaceY < LANDMARK_MIN_SURFACE_Y ? null : { cx, cz, x, z, y, surfaceY };
}

/** The great landmark of a cell, as world/landmarkField.js greatLandmarkOf finds it. */
function greatOf(w: World, gx: number, gz: number, ask: Asker, lair: Flat, carved: boolean) {
  const key = gx * 1048576 + gz;
  let best = w.cells.get(key);
  if (best !== undefined) return best;
  best = null;
  for (let cz = gz * GREAT_CELL; cz < (gz + 1) * GREAT_CELL; cz++) {
    for (let cx = gx * GREAT_CELL; cx < (gx + 1) * GREAT_CELL; cx++) {
      const s = siteAt(cx, cz, ask, lair);
      if (s && (!best || greater(s, best, carved))) best = s;
    }
  }
  w.cells.set(key, best);
  return best;
}

function sitesNear(w: World, cx: number, cz: number, ask: Asker, lair: Flat, carved: boolean) {
  const out: Near[] = [];
  for (let dz = -REACH_CHUNKS; dz <= REACH_CHUNKS; dz++) {
    for (let dx = -REACH_CHUNKS; dx <= REACH_CHUNKS; dx++) {
      const s = siteAt(cx + dx, cz + dz, ask, lair);
      if (!s) continue;
      const g = greatOf(w, Math.floor(s.cx / GREAT_CELL), Math.floor(s.cz / GREAT_CELL), ask, lair, carved);
      const great = !!g && g.cx === s.cx && g.cz === s.cz;
      if (!great && (Math.abs(dx) > 2 || Math.abs(dz) > 2)) continue;
      out.push({ x: s.x, z: s.z, y: s.y, pad: great ? LANDMARK_PAD.great : LANDMARK_PAD.small, size: great ? 1 : 2 });
    }
  }
  const mx = cx * CHUNK_SIZE + CHUNK_SIZE / 2, mz = cz * CHUNK_SIZE + CHUNK_SIZE / 2;
  if (Math.hypot(lair.x - mx, lair.z - mz) < LANDMARK_PAD.lair.flat + LANDMARK_PAD.lair.blend + CHUNK_SIZE) {
    w.lairY ??= groundOf(ask.raw(lair.x, lair.z));
    out.push({ x: lair.x, z: lair.z, y: w.lairY, pad: LANDMARK_PAD.lair, size: 0 });
  }
  out.sort((a, b) => a.size - b.size);
  return out.length ? out : null;
}
