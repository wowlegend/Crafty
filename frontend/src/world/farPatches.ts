// farPatches.js: which squares of far land are drawn this frame, and how finely. The land is one grid drawn many times
// over: a patch is FAR_STEP cells of its map a side, patches double in size with distance (a quadtree), and near the end
// of its ring each vertex slides onto the next coarser grid, so rings meet without a crack or a pop. Pure.
import type { Plane } from 'three';
import { FAR_LEVELS, FAR_N, FAR_STEP, FAR_BLOCKS, FAR_REACH, farCell } from './farLevels.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { buildLoadedMask } from './loadedChunks.ts';

/** A map's grid is drawn out to this many of its cells from the eye; the vertices slide over the last share of it. */
export const RING_CELLS = 128;
export const MORPH_FROM = 0.86;
export const MORPH_TO = 0.98;
/** Most patches a frame can hold; about 230 are in reach all round. */
export const MAX_PATCHES = 512;
/** Numbers per patch: its corner's x and z, its cell and its level. */
export const PATCH_STRIDE = 4;

/** Where a map in place lies, in its own texels, and its blocks' heights (world/farLevels.js levelBounds). */
export interface PlacedMap { ox: number; oz: number; bounds: Float32Array }
/** Whether `map` holds everything its ring needs round the eye. */
export function levelCovers(map: PlacedMap | null, level: number, x: number, z: number) {
  if (!map) return false;
  const u = x / farCell(level) - map.ox, v = z / farCell(level) - map.oz, m = RING_CELLS + 2;
  return u >= m && v >= m && u <= FAR_N - m && v <= FAR_N - m;
}

const outOfView = (planes: readonly Plane[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
  for (let p = 0; p < 6; p++) {
    const { normal: n, constant } = planes[p];
    if (n.x * (n.x > 0 ? x1 : x0) + n.y * (n.y > 0 ? y1 : y0) + n.z * (n.z > 0 ? z1 : z0) + constant < 0) return true;
  }
  return false;
};

type Mask = ReturnType<typeof buildLoadedMask>;
/** What the patches are being picked for, and those picked so far: x, z and what loadedUnder said of each, by level. Kept from frame to frame: made
 *  anew, or emptied by an array's length, they were 13 KB of rubbish a frame. */
const now: { x: number; z: number; planes: readonly Plane[]; maps: readonly (PlacedMap | null)[]; mask: Mask | null; finest: number } = { x: 0, z: 0, planes: [], maps: [], mask: null, finest: 0 };
const byLevel = Array.from({ length: FAR_LEVELS }, () => new Float64Array(MAX_PATCHES * 3)), picked = new Int32Array(FAR_LEVELS);
const count = { edge: 0, open: 0 };

const loaded = (mask: Mask, i: number, j: number) => i >= 0 && j >= 0 && i < mask.size && j < mask.size && mask.data[j * mask.size + i] > 0;
/** 0 no loaded chunk under the patch, 1 some, 2 all of it and all round it. The outermost chunks count as some: their
 *  ground stops short of their far sides, and the far land shows in that strip (farLandNodeMaterial.ts insideLoaded). */
function loadedUnder(mask: Mask, x0: number, z0: number, size: number) {
  const i0 = Math.floor(x0 / CHUNK_SIZE) - mask.originX, j0 = Math.floor(z0 / CHUNK_SIZE) - mask.originZ;
  const n = Math.max(1, Math.round(size / CHUNK_SIZE));
  if (i0 + n <= 0 || j0 + n <= 0 || i0 >= mask.size || j0 >= mask.size) return 0;
  let some = false, all = true;
  for (let j = j0; j < j0 + n; j++) {
    for (let i = i0; i < i0 + n; i++) {
      if (loaded(mask, i, j)) some = true; else all = false;
    }
    if (some && !all) return 1;
  }
  if (!all) return some ? 1 : 0;
  for (let k = -1; k <= n; k++) {
    if (!loaded(mask, i0 + k, j0 - 1) || !loaded(mask, i0 + k, j0 + n) || !loaded(mask, i0 - 1, j0 + k) || !loaded(mask, i0 + n, j0 + k)) return 1;
  }
  return 2;
}

function visit(level: number, ix: number, iz: number, lo: number, hi: number) {
  const size = FAR_STEP * farCell(level), x0 = ix * size, z0 = iz * size, { x, z, finest, mask } = now;
  const dx = Math.max(x0 - x, 0, x - x0 - size), dz = Math.max(z0 - z, 0, z - z0 - size), d = Math.sqrt(dx * dx + dz * dz);
  if (d > FAR_REACH || !mask) return;
  const map = now.maps[level];
  if (level >= finest && map) {
    const bi = ix - map.ox / FAR_STEP, bj = iz - map.oz / FAR_STEP;
    if (bi >= 0 && bj >= 0 && bi < FAR_BLOCKS && bj < FAR_BLOCKS) {
      lo = Math.floor(map.bounds[(bj * FAR_BLOCKS + bi) * 2]) - 2; // whole numbers: a call hands any other over in a box of its own
      hi = Math.ceil(map.bounds[(bj * FAR_BLOCKS + bi) * 2 + 1]) + 2;
    }
  }
  if (outOfView(now.planes, x0, lo, z0, x0 + size, hi, z0 + size)) return;
  if (level > finest && d < RING_CELLS * farCell(level - 1)) {
    for (let q = 0; q < 4; q++) visit(level - 1, ix * 2 + (q & 1), iz * 2 + (q >> 1), lo, hi);
    return;
  }
  const under = loadedUnder(mask, x0, z0, size);
  if (under === 2 || picked[level] === MAX_PATCHES) return;
  const list = byLevel[level], at = picked[level]++ * 3;
  list[at] = x0; list[at + 1] = z0; list[at + 2] = under;
}

/**
 * Fill `edge` and `open` (Float32Arrays of MAX_PATCHES patches) with the patches in view: `edge` those that share ground
 * with a loaded chunk, whose shader must cut the chunk's square out, `open` the rest, finest first in each. `mask` is world/loadedChunks.js
 * buildLoadedMask's answer. Returns { edge, open } counts, the same object each time.
 */
export function selectPatches({ x, z, planes, maps, mask, edge, open }: {
  x: number; z: number; planes: readonly Plane[]; maps: readonly (PlacedMap | null)[]; mask: Mask; edge: Float32Array; open: Float32Array;
}) {
  let finest = FAR_LEVELS;
  while (finest > 0 && levelCovers(maps[finest - 1], finest - 1, x, z)) finest -= 1;
  count.edge = count.open = 0;
  if (finest === FAR_LEVELS) return count;
  picked.fill(0);
  now.x = x; now.z = z; now.planes = planes; now.maps = maps; now.mask = mask; now.finest = finest;

  const top = FAR_LEVELS - 1, size = FAR_STEP * farCell(top);
  for (let iz = Math.floor((z - FAR_REACH) / size); iz * size <= z + FAR_REACH; iz++) {
    for (let ix = Math.floor((x - FAR_REACH) / size); ix * size <= x + FAR_REACH; ix++) visit(top, ix, iz, -20, 260);
  }
  for (let l = 0; l < FAR_LEVELS; l++) {
    const list = byLevel[l];
    for (let i = 0; i < picked[l] * 3; i += 3) {
      const into = list[i + 2] === 1 ? 'edge' : 'open', out = into === 'edge' ? edge : open;
      if (count[into] >= MAX_PATCHES) continue;
      const o = count[into]++ * PATCH_STRIDE;
      out[o] = list[i]; out[o + 1] = list[i + 1]; out[o + 2] = farCell(l); out[o + 3] = l;
    }
  }
  return count;
}

/** The patch's grid: FAR_STEP cells a side drawn every `step` cells, facing up. */
export function patchGrid(step = 1) {
  const n = FAR_STEP / step, position = new Float32Array((n + 1) * (n + 1) * 3), index = new Uint16Array(n * n * 6);
  for (let j = 0, v = 0; j <= n; j++) for (let i = 0; i <= n; i++) { position[v++] = i * step; position[v++] = 0; position[v++] = j * step; }
  for (let j = 0, k = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      // Split along alternating diagonals, so a ridge is not notched one way only.
      if ((i + j) & 1) index.set([a, c, b, b, c, d], k); else index.set([a, c, d, a, d, b], k);
      k += 6;
    }
  }
  return { position, index };
}
