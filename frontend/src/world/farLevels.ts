// farLevels.js: the land past the loaded chunks as nested square maps round the player, each twice as coarse as the one
// inside it (a geometry clipmap). A map holds what the far land's shader reads at a point: the ground's height, its
// normal, its biome's colour, snow, bare rock, trees, how open the sky is above it, and how high the hills stand round it
// in eight directions, which is what lets a mountain shade the valley behind it at any hour. The far-land worker
// (world/farLand.worker.js) fills and moves the maps; render/FarLand.jsx draws them. Pure.
import * as THREE from 'three';
import { computeHeight, fieldsAbout, landBeforeMissions } from './heightAt.ts';
import { fieldAt, fieldHere } from './terraces.ts';
import { BLOCK_ID } from './blockIds.ts';
import { seaTreeless } from '../sea/seaColumn.ts';
import { lawAt, sunkBy, WADES_M } from './law.ts';
import { oceanGroundY, OCEAN_CONTINENT_THRESHOLD, SEA_LEVEL, BEACH_BAND_TOP } from './oceanProfile.ts';
import { snowLine, wanderedLine, TREE_LINE, ROCK_LINE } from './columnSurface.ts';
import { RIVER_WATER_STRENGTH, RIVER_BED_Y } from './heightAt.ts';
import { isCarved, vegRandom, type Noise } from './worldNoise.ts';
import { climateTable, hexLinear, CLIMATE_CHANNELS, FAR_BIOME, type ClimateTable } from './farPalette.ts';
import { BIOME_NAMES, pickBiome } from './biomeTable.ts';
import { biomeShares } from './coverBiomes.ts';
import { bloomAt, newBloom } from './blooms.ts';
import { bedColour, growthOf, newGrowth } from './seaBed.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { FarEdits } from './farEdits.ts';
import { onStack } from './seaStacks.ts';
import { woodDensity, crowded, DENSEST, ROOM_MOST } from './treePlanting.ts';

/** Texels a side of a map, and how many maps. */
export const FAR_N = 384;
export const FAR_LEVELS = 5;
/** Metres between a map's texels: 2, 4, 8, 16, 32. */
export const farCell = (level: number) => 2 << level;
/** A map follows the player in steps of this many of its texels: a patch's width, so patches and maps share edges. */
export const FAR_STEP = 32;
/** How far the far land is drawn, metres. The camera's far plane (GameScene.jsx) sits past it. */
export const FAR_REACH = 2850;
/** The water's level (world/oceanProfile.js SEA_LEVEL): the lowest anything can stand in the way of the light. */
export const FAR_SEA_Y = SEA_LEVEL;
/** The directions the horizon is kept for: k turns of 45 degrees from +z toward +x. */
export const HORIZON_DIRS = 8;

/** The map corner's texel index, on one axis, for a player at `p`: a multiple of FAR_STEP. */
export function levelOrigin(p: number, level: number) {
  return Math.round(p / farCell(level) / FAR_STEP) * FAR_STEP - FAR_N / 2;
}
/** How far past the half of a step the player goes before a map follows, texels. A map holds some 60 more than are drawn round them, and making
 *  one takes a tenth of a second and sends four megabytes: whoever paces over one of its lines in a fight does not have it go with them. */
const SLACK = 6;
/** Where a map whose corner is at `origin` (NaN for none yet) is to have it, on one axis, for a player at `p`. */
export function followOrigin(origin: number, p: number, level: number) {
  return Math.abs(p / farCell(level) - origin - FAR_N / 2) <= FAR_STEP / 2 + SLACK ? origin : levelOrigin(p, level);
}

export type Level = ReturnType<typeof makeLevel>;
/** A level's maps. `h` metres; `a` half floats: normal x, normal z, arid, bare; `b` sRGB ground colour and the trees'
 *  crowns; `c` snow, openness, the forest's density, how much of it is conifers; `d0`, `d1` the horizon's sines, four directions each. */
export function makeLevel(level: number) {
  const n = FAR_N * FAR_N;
  return {
    level, ox: NaN, oz: NaN,
    wood: new Float32Array(n), // the chance a column here roots a tree; the worker's own, not sent
    grown: new Uint8Array(n), // how much of the ground the crowns cover by that chance alone, before any is laid down one by one; not sent either
    h: new Float32Array(n), a: new Uint16Array(n * 4), b: new Uint8Array(n * 4), c: new Uint8Array(n * 4),
    d0: new Uint8Array(n * 4), d1: new Uint8Array(n * 4),
  };
}
export const LEVEL_ARRAYS = ['h', 'a', 'b', 'c', 'd0', 'd1'] as const satisfies readonly (keyof Level)[];
export type LevelArray = (typeof LEVEL_ARRAYS)[number];
/** All a level is, to go on from another day. */
export const wholeLevel = (map: Level) => [map.wood, map.grown, ...LEVEL_ARRAYS.map((name) => map[name])];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0: number, e1: number, v: number) => { const t = clamp01((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const byte = (v: number) => Math.round(clamp01(v) * 255);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const SRGB = new Uint8Array(4097).map((_, i) => byte(toSrgb(i / 4096)));
const half = THREE.DataUtils.toHalfFloat;

const SAND = BLOCK_ID.sand, STONE = BLOCK_ID.stone;
const BEACH = hexLinear(FAR_BIOME.desert.ground);
const ROOM = Math.PI * ROOM_MOST * ROOM_MOST;
/** A crown's radius from above, metres: a broad tree's, a pine's. */
const CROWN_R = 4.1, CONIFER_R = 2.3;

let table: ClimateTable | null = null;
const shares = new Float32Array(BIOME_NAMES.length), bloom = newBloom();
const growth = newGrowth(), bed = [0, 0, 0];
/** How much of a hill's colour its flowers are, seen from afar. */
const FLOWERY = 1;
const climate = new Float32Array(CLIMATE_CHANNELS);

const ABOUT = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]] as const;
/** A column as the far land keeps it: its height, linear ground colour, and what grows and lies there, 0 to 1. */
export interface FarPoint { h: number; r: number; g: number; b: number; snow: number; arid: number; bare: number; conifer: number; wood: number; trees: number }
const point: FarPoint = { h: 0, r: 0, g: 0, b: 0, snow: 0, arid: 0, bare: 0, conifer: 0, wood: 0, trees: 0 };
/**
 * One column as the far land keeps it, into `out`: height, linear ground colour, snow, arid, bare, the wood's density and
 * how much of the ground its crowns cover. A river
 * narrower than the map's texels is widened to them, so it stays one line to the horizon.
 */
export function farPoint(noise2D: Noise, x: number, z: number, cell: number, out: FarPoint) {
  table ??= climateTable();
  const { continent, moisture, temperature, n, baseHeight, river, block } = computeHeight(noise2D, x, z);
  let h = (continent < OCEAN_CONTINENT_THRESHOLD ? oceanGroundY(baseHeight, n, continent) : baseHeight) + 0.5;
  if (river.strength >= RIVER_WATER_STRENGTH && river.dist <= Math.max(river.halfWidth, cell * 0.55)) h = Math.min(h, RIVER_BED_Y + 1);
  // Terraced fields are drawn whole, water and walls (render/FieldsView.tsx): between two texels no slope may stand out of a wall, so it stays as low as the lowest field about.
  const fields = fieldsAbout(noise2D, x, z);
  if (fields && fieldAt(noise2D, fields, x, z, baseHeight).much > 0.97 && fieldHere.way < 0.3) for (const [a, b] of ABOUT) h = Math.min(h, fieldAt(noise2D, fields, x + a * cell, z + b * cell, baseHeight).y + 0.4);
  table.sample(temperature, moisture, continent, climate);
  out.h = h;
  out.r = climate[0]; out.g = climate[1]; out.b = climate[2];
  // The pirate sea says what its own ground is made of (sea/seaColumn.js).
  const golden = block === SAND && lawAt(noise2D) !== 'winter';
  if (golden) [out.r, out.g, out.b] = BEACH;
  const cap = smooth(-9, 9, h - snowLine(n, temperature));
  out.snow = Math.max(climate[3], cap);
  out.arid = climate[4];
  out.bare = block === STONE || (onStack(continent) && out.arid > 0.5) ? 1 : smooth(-8, 8, h - wanderedLine(ROCK_LINE, n));
  out.conifer = climate[5];
  // A river of flowers colours its hill as far as it can be seen, and thinner where a map's texel is wider than it.
  if (!block && h > SEA_LEVEL + 4 && bloomAt(noise2D, biomeShares(temperature, moisture, continent, shares), x, z, bloom).share > 0) {
    const k = Math.min(1, bloom.share * 1.6) * FLOWERY * (1 - smooth(ROCK_LINE - 30, ROCK_LINE, h));
    out.r += (bloom.rgb[0] - out.r) * k; out.g += (bloom.rgb[1] - out.g) * k; out.b += (bloom.rgb[2] - out.b) * k;
  }
  if (cell <= 8 && h < SEA_LEVEL - 1.2) {
    bed[0] = out.r; bed[1] = out.g; bed[2] = out.b;
    bedColour(growthOf(noise2D, biomeShares(temperature, moisture, continent, shares), x, z, SEA_LEVEL - h, growth), bed);
    [out.r, out.g, out.b] = bed as [number, number, number];
  }
  const y = h - 0.5, grows = 1 - smooth(-6, 6, h - wanderedLine(TREE_LINE, n));
  out.wood = 0;
  const drowned = y <= SEA_LEVEL && y > SEA_LEVEL - WADES_M && sunkBy(noise2D, x, z) > 0;
  if (grows > 0 && (y > SEA_LEVEL || drowned) && cap < 1 && !block && !seaTreeless(noise2D, x, z, landBeforeMissions(noise2D))) {
    const biome = pickBiome(cap > 0.5 ? 0 : temperature, moisture, continent);
    const top = !drowned && y < BEACH_BAND_TOP && (biome.name !== 'swamp' || !isCarved(noise2D)) ? SAND : biome.surfaceBlock;
    if (top !== SAND || !onStack(continent)) out.wood = grows * woodDensity(noise2D, top, biome.flora, Math.floor(y), x, z, continent);
  }
  // Neighbours thin a dense wood to about one tree in ROOM_MOST metres' round; what is left spreads its crown.
  const stand = (1 - Math.exp(-out.wood * ROOM)) / ROOM, crown = CROWN_R + (CONIFER_R - CROWN_R) * out.conifer;
  out.trees = 1 - Math.exp(-stand * Math.PI * crown * crown);
  return out;
}

/** Shift a map's kept texels by (di, dj) texels, `k` numbers each. */
function shift(arr: Float32Array | Uint16Array | Uint8Array, k: number, di: number, dj: number) {
  const row = FAR_N * k;
  const rows = dj >= 0 ? [0, FAR_N, 1] : [FAR_N - 1, -1, -1];
  for (let j = rows[0]; j !== rows[1]; j += rows[2]) {
    const from = j + dj;
    if (from < 0 || from >= FAR_N) continue;
    const a = Math.max(0, di), b = Math.min(FAR_N, FAR_N + di);
    if (b > a) arr.copyWithin(j * row + (a - di) * k, from * row + a * k, from * row + b * k);
  }
}

/** What players changed, as the maps are filled: the edits, and the share of the wood round a point that was felled. */
export interface FarChanges { edits: FarEdits; felledShare(x: number, z: number): number; forget(): void }
/** Ground dug this deep shows rock, not turf. */
const BARE_FROM = 4;

/** The height of a river drawn as wide as a texel, which is not a finer map's to take. */
const RIVER_TOP = RIVER_BED_Y + 1;
/** Copies a column that `outer` holds already. Whether it does. */
function take(map: Level, outer: Level, i: number, j: number) {
  const I = ((map.ox + i) >> 1) - outer.ox, J = ((map.oz + j) >> 1) - outer.oz;
  if (I < 0 || J < 0 || I >= FAR_N || J >= FAR_N) return false;
  const from = J * FAR_N + I, o = j * FAR_N + i, p = from * 4, q = o * 4;
  if (outer.h[from] === RIVER_TOP) return false;
  map.h[o] = outer.h[from]; map.wood[o] = outer.wood[from]; map.grown[o] = outer.grown[from];
  map.a[q + 2] = outer.a[p + 2]; map.a[q + 3] = outer.a[p + 3];
  map.b[q] = outer.b[p]; map.b[q + 1] = outer.b[p + 1]; map.b[q + 2] = outer.b[p + 2]; map.b[q + 3] = outer.grown[from];
  map.c[q] = outer.c[p]; map.c[q + 2] = outer.grown[from]; map.c[q + 3] = outer.c[p + 3];
  return true;
}

/** Fill the columns of texels [i0, i1) x [j0, j1): everything but what neighbours decide (normals, horizon, crowns). */
function fillColumns(map: Level, noise2D: Noise, changes: FarChanges | null, i0: number, i1: number, j0: number, j1: number, outer: Level | null = null) {
  const cell = farCell(map.level), holes = changes?.edits.digs((map.ox + i0 - 1) * cell, (map.oz + j0 - 1) * cell, (map.ox + i1) * cell, (map.oz + j1) * cell) ?? [];
  const known = outer && !holes.length ? outer : null; // a hole takes less off a wider texel
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      // One column in four is the coarser map's as well.
      if (known && ((map.ox + i) & 1) === 0 && ((map.oz + j) & 1) === 0 && take(map, known, i, j)) continue;
      const p = farPoint(noise2D, (map.ox + i) * cell, (map.oz + j) * cell, cell, point);
      if (changes && p.trees > 0) p.trees *= 1 - changes.felledShare((map.ox + i) * cell, (map.oz + j) * cell);
      const o = j * FAR_N + i, q = o * 4;
      map.h[o] = p.h; map.wood[o] = p.wood; map.grown[o] = byte(p.trees);
      map.a[q + 2] = half(p.arid); map.a[q + 3] = half(p.bare);
      map.b[q] = SRGB[Math.round(clamp01(p.r) * 4096)]; map.b[q + 1] = SRGB[Math.round(clamp01(p.g) * 4096)]; map.b[q + 2] = SRGB[Math.round(clamp01(p.b) * 4096)];
      map.b[q + 3] = byte(p.trees);
      map.c[q] = byte(p.snow); map.c[q + 2] = byte(p.trees); map.c[q + 3] = byte(p.conifer);
    }
  }
  // A dug column takes its own share off the texel it lies in, so a pit is as deep as it is wide enough to be seen.
  for (const { x, z, depth } of holes) {
    const i = Math.round(x / cell) - map.ox, j = Math.round(z / cell) - map.oz;
    if (i < i0 || i >= i1 || j < j0 || j >= j1) continue;
    const o = j * FAR_N + i, share = 1 / (cell * cell);
    map.h[o] -= depth * share;
    if (depth >= BARE_FROM) map.a[o * 4 + 3] = half(Math.min(1, THREE.DataUtils.fromHalfFloat(map.a[o * 4 + 3]) + share));
  }
}

/** The normals, from the heights either side: across two texels, so a ridge one texel wide still turns the light. */
function fillNormals(map: Level, i0: number, i1: number, j0: number, j1: number) {
  const { h, a } = map, w = 2 * farCell(map.level), N = FAR_N;
  for (let j = j0; j < j1; j++) {
    const up = Math.max(0, j - 1) * N, down = Math.min(N - 1, j + 1) * N;
    for (let i = i0; i < i1; i++) {
      const l = Math.max(0, i - 1), r = Math.min(N - 1, i + 1), row = j * N;
      const nx = (h[row + l] - h[row + r]) / w, nz = (h[up + i] - h[down + i]) / w;
      const k = 1 / Math.sqrt(nx * nx + 1 + nz * nz), q = (row + i) * 4;
      a[q] = half(nx * k); a[q + 1] = half(nz * k);
    }
  }
}

/** Levels whose texels are small enough to show single trees: their crowns are splatted one by one. */
export const CROWN_LEVELS = 3;

/** Whether the trunk rooted on column (x, z) was cut: anything taken from the first metres over ground at about `y`. */
function cutAt(changes: FarChanges | null, y: number, x: number, z: number) {
  if (!changes || changes.felledShare(x, z) === 0) return false;
  for (let k = -1; k <= 5; k++) if (changes.edits.at(x, Math.floor(y) + k, z) === 0) return true;
  return false;
}

/**
 * The trees' crowns as the ground under them sees them, where a texel can show it: every column that roots a tree darkens
 * the texels its crown lies over. The wood's density is the map's own, so this asks no column for its exact surface.
 */
function fillCrowns(map: Level, seed: number, changes: FarChanges | null, i0: number, i1: number, j0: number, j1: number) {
  const cell = farCell(map.level), N = FAR_N;
  const w = i1 - i0, open = new Float32Array(w * (j1 - j0)).fill(1);
  const reach = Math.ceil((CROWN_R + cell) / cell) * cell;
  const hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt);
  for (let z = (map.oz + j0) * cell - reach; z < (map.oz + j1) * cell + reach; z++) {
    const v = z / cell - map.oz, row = Math.min(N - 1, Math.max(0, Math.round(v))) * N, last = (map.ox + i1) * cell + reach;
    // A texel's columns together, and none of them where no wood stands.
    for (let x = (map.ox + i0) * cell - reach, near = 0, until = x; x < last; x++) {
      if (x >= until) {
        const col = Math.round(x / cell - map.ox);
        near = row + Math.min(N - 1, Math.max(0, col)); until = Math.ceil((col + map.ox + 0.5) * cell);
        if (map.wood[near] <= 0) { x = until - 1; continue; }
      }
      const h = vegRandom(seed, x, z, 1);
      if (h >= DENSEST) continue;
      const u = x / cell - map.ox;
      if (h >= map.wood[near] || crowded(hash, x, z, h, ROOM_MOST) || cutAt(changes, map.h[near], x, z)) continue;
      const crown = CROWN_R + (CONIFER_R - CROWN_R) * (map.c[near * 4 + 3] / 255);
      const e = Math.ceil((crown + cell) / cell);
      for (let j = Math.floor(v) - e + 1; j <= Math.floor(v) + e; j++) {
        if (j < j0 || j >= j1) continue;
        for (let i = Math.floor(u) - e + 1; i <= Math.floor(u) + e; i++) {
          if (i < i0 || i >= i1) continue;
          const cover = cell > crown
            ? ((Math.PI * crown * crown) / (cell * cell)) * Math.max(0, 1 - Math.abs(i - u)) * Math.max(0, 1 - Math.abs(j - v))
            : clamp01((crown + cell * 0.5 - Math.hypot(i - u, j - v) * cell) / cell);
          open[(j - j0) * w + i - i0] *= 1 - Math.min(1, cover);
        }
      }
    }
  }
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) map.b[(j * N + i) * 4 + 3] = byte(1 - open[(j - j0) * w + i - i0]);
}

const STEPS = [1, 2, 3, 5, 8, 12, 18, 27];

/** How steeply the land rises from each texel, as far as it was looked. */
const tans = new Float64Array(FAR_N * FAR_N);
const SQUARE = Float64Array.from({ length: 256 }, (_, v) => (v / 255) ** 2);

/**
 * How high the land stands round every texel, as the sine of its elevation in each of HORIZON_DIRS directions: this map's
 * own heights out to STEPS' last texel, and past them what the next coarser map (`outer`) already found.
 */
function fillHorizon(map: Level, outer: Level | null) {
  const N = FAR_N, { h, d0, d1, c } = map, cell = farCell(map.level);
  const steps = outer ? STEPS : [...STEPS, 40, 60];
  for (let k = 0; k < HORIZON_DIRS; k++) {
    const dx = Math.sin((k * Math.PI) / 4), dz = Math.cos((k * Math.PI) / 4);
    const out = k < 4 ? d0 : d1, ch = k & 3;
    const from = outer && (k < 4 ? outer.d0 : outer.d1);
    const di = steps.map((s) => Math.round(dx * s)), dj = steps.map((s) => Math.round(dz * s));
    const inv = steps.map((_, s) => 1 / (Math.hypot(di[s], dj[s]) * cell));
    tans.fill(0);
    // One step of all the texels after another: none of them asks whether it is still on the map.
    for (let s = 0; s < steps.length; s++) {
      const i0 = Math.max(0, -di[s]), i1 = Math.min(N, N - di[s]), j1 = Math.min(N, N - dj[s]), off = dj[s] * N + di[s], per = inv[s];
      for (let j = Math.max(0, -dj[s]); j < j1; j++) {
        for (let o = j * N + i0, end = j * N + i1; o < end; o++) {
          const y = h[o], t = (h[o + off] - (y > FAR_SEA_Y ? y : FAR_SEA_Y)) * per;
          if (t > tans[o]) tans[o] = t;
        }
      }
    }
    for (let j = 0; j < N; j++) {
      const oj = outer ? ((map.oz + j) >> 1) - outer.oz : 0;
      for (let i = 0; i < N; i++) {
        const o = j * N + i, tan = tans[o];
        let sin = tan > 0 ? tan / Math.sqrt(1 + tan * tan) : 0;
        if (from) {
          const far = from[(oj * N + ((map.ox + i) >> 1) - outer.ox) * 4 + ch] / 255;
          if (far > sin) sin = far;
        }
        out[o * 4 + ch] = sin * 255 + 0.5;
      }
    }
  }
  for (let o = 0; o < N * N * 4; o += 4) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += SQUARE[d0[o + k]] + SQUARE[d1[o + k]];
    c[o + 1] = byte(1 - sum / HORIZON_DIRS);
  }
}

/**
 * Bring `map` round (ox, oz) (levelOrigin's), keeping the texels it already holds. `outer` is the next coarser map, already
 * in place, or null for the last. Returns how many columns it had to compute.
 */
export function moveLevel(map: Level, outer: Level | null, noise2D: Noise, seed: number, ox: number, oz: number, changes: FarChanges | null = null) {
  const N = FAR_N, di = ox - map.ox, dj = oz - map.oz;
  const fresh = !(Math.abs(di) < N && Math.abs(dj) < N);
  map.ox = ox; map.oz = oz;
  const strips: [i0: number, i1: number, j0: number, j1: number][] = [];
  if (fresh) strips.push([0, N, 0, N]);
  else {
    for (const [name, k] of [['h', 1], ['wood', 1], ['grown', 1], ['a', 4], ['b', 4], ['c', 4]] as const) shift(map[name], k, di, dj);
    if (di) strips.push(di > 0 ? [N - di, N, 0, N] : [0, -di, 0, N]);
    if (dj) strips.push(dj > 0 ? [0, N, N - dj, N] : [0, N, 0, -dj]);
  }
  let columns = 0;
  for (const s of strips) { fillColumns(map, noise2D, changes, ...s, outer); columns += (s[1] - s[0]) * (s[3] - s[2]); }
  for (const [i0, i1, j0, j1] of strips) fillNormals(map, Math.max(0, i0 - 1), Math.min(N, i1 + 1), Math.max(0, j0 - 1), Math.min(N, j1 + 1));
  if (map.level < CROWN_LEVELS) for (const s of strips) fillCrowns(map, seed, changes, ...s);
  fillHorizon(map, outer);
  return columns;
}

/**
 * Read a map's texels round changed chunks (`at`, their corners in metres) again. Whether it shows any of it: a tree felled or
 * a hole dug is nothing to a texel sixteen metres wide. The horizon waits for the map's next move.
 */
export function mendLevel(map: Level, noise2D: Noise, seed: number, at: readonly (readonly [x: number, z: number])[], changes: FarChanges) {
  const N = FAR_N, cell = farCell(map.level), edge = Math.ceil(8 / cell) + 1;
  let seen = false;
  for (const [x, z] of at) {
    const i0 = Math.max(0, Math.floor(x / cell) - map.ox - edge), i1 = Math.min(N, Math.ceil((x + CHUNK_SIZE) / cell) - map.ox + edge);
    const j0 = Math.max(0, Math.floor(z / cell) - map.oz - edge), j1 = Math.min(N, Math.ceil((z + CHUNK_SIZE) / cell) - map.oz + edge);
    if (i0 >= i1 || j0 >= j1) continue;
    const was: number[] = [];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const o = j * N + i; was.push(map.h[o], map.b[o * 4 + 3], map.c[o * 4 + 2]); }
    fillColumns(map, noise2D, changes, i0, i1, j0, j1);
    fillNormals(map, Math.max(0, i0 - 1), Math.min(N, i1 + 1), Math.max(0, j0 - 1), Math.min(N, j1 + 1));
    if (map.level < CROWN_LEVELS) fillCrowns(map, seed, changes, i0, i1, j0, j1);
    let k = 0;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const o = j * N + i;
      if (Math.abs(map.h[o] - was[k]) > 0.2 || Math.abs(map.b[o * 4 + 3] - was[k + 1]) > 8 || Math.abs(map.c[o * 4 + 2] - was[k + 2]) > 8) seen = true;
      k += 3;
    }
  }
  return seen;
}

/** Blocks of FAR_STEP texels a side of a map, and each one's lowest and highest drawn ground: [min, max] per block. */
export const FAR_BLOCKS = FAR_N / FAR_STEP;
export function levelBounds(map: Level) {
  const out = new Float32Array(FAR_BLOCKS * FAR_BLOCKS * 2);
  for (let bj = 0; bj < FAR_BLOCKS; bj++) {
    for (let bi = 0; bi < FAR_BLOCKS; bi++) {
      let lo = Infinity, hi = -Infinity;
      for (let j = bj * FAR_STEP; j <= Math.min(FAR_N - 1, (bj + 1) * FAR_STEP); j++) {
        for (let i = bi * FAR_STEP; i <= Math.min(FAR_N - 1, (bi + 1) * FAR_STEP); i++) {
          const y = map.h[j * FAR_N + i];
          if (y < lo) lo = y;
          if (y > hi) hi = y;
        }
      }
      out.set([lo, hi], (bj * FAR_BLOCKS + bi) * 2);
    }
  }
  return out;
}
