// The meadow's clumps for one chunk: where each grass clump stands, its layer and its tint. Pure, so the terrain worker
// calls it and node tests drive it. render/Meadow.jsx draws them.
//
// LAYERS. Every grass column holds MEADOW_LAYERS clumps, and the output is stored layer by layer: layer 0 holds one clump
// on every grass column, layer 1 a second, and so on. So the first k layers are an even k clumps a square metre over the
// whole chunk, and the renderer thins the meadow with distance by drawing fewer layers, with no sort and no gaps.
// Within a column the clumps follow a two-dimensional golden-ratio sequence (R2) from a hashed start, so any first k of
// them are spread over the square metre rather than piled in one corner.
import { hash01 } from '../game/grassVariation.js';
import { CHUNK_SIZE } from './chunkLayout.js';

/** Clumps per grass column (a square metre) at full density. A tier draws this many layers or fewer. */
export const MEADOW_LAYERS = 12;
/** Floats per clump in `origins` (x, y, z, layer) and in `tints` (r, g, b). */
export const ORIGIN_STRIDE = 4;
export const TINT_STRIDE = 3;
/** The layer a clump with no ground to stand on carries: past every tier's, so the shaders never grow it. */
export const HIDDEN_LAYER = 1e4;

// R2's steps: the plastic number's inverse and its square (Roberts 2018), the low-discrepancy 2D additive sequence.
const R2_X = 0.7548776662466927;
const R2_Z = 0.5698402909980532;
/** A clump's foot stays this far inside its column, so its blades rise from the column it was counted on. */
const EDGE = 0.04;
/** Tint spread around the biome's multiplier: value moves all three channels, hue tips red against blue. */
const TINT_VALUE = 0.08;
const TINT_HUE = 0.05;

/**
 * The chunk's clumps.
 *
 * @param {object} p
 * @param {Uint8Array} p.grass      per column (x + z * size), 1 where the column's top is natural grass to grow on
 * @param {number} p.size           chunk width and depth
 * @param {number} p.originX        world x of the chunk's column 0
 * @param {number} p.originZ        world z of the chunk's column 0
 * @param {(lx:number, lz:number)=>number} p.groundAt  the ground's height at chunk-local (lx, lz); NaN hides the clump
 * @param {Uint8Array|null} [p.biomeIds]  per column biome id, indexing `biomeTint`
 * @param {ArrayLike<number>|null} [p.biomeTint]  rgb multiplier triples by biome id
 * @param {number} [p.layers]       clumps per grass column
 * @returns {{origins: Float32Array, tints: Float32Array, count: number, columns: number, layers: number}}
 *   `columns` is the chunk's grass columns; layer k starts at instance k * columns.
 */
export function meadowClumps({ grass, size, originX, originZ, groundAt, biomeIds = null, biomeTint = null, layers = MEADOW_LAYERS }) {
  const cols = [];
  for (let i = 0; i < size * size; i++) if (grass[i]) cols.push(i);
  const n = cols.length;
  const origins = new Float32Array(n * layers * ORIGIN_STRIDE);
  const tints = new Float32Array(n * layers * TINT_STRIDE);
  for (let c = 0; c < n; c++) {
    const i = cols[c];
    const x = i % size, z = (i - x) / size;
    const wx = originX + x, wz = originZ + z;
    const sx = hash01(wx, wz, 40), sz = hash01(wx, wz, 41);
    const b3 = biomeTint && biomeIds ? Math.min(Math.max(0, biomeIds[i] | 0), biomeTint.length / 3 - 1) * 3 : -1;
    const mr = b3 < 0 ? 1 : biomeTint[b3], mg = b3 < 0 ? 1 : biomeTint[b3 + 1], mb = b3 < 0 ? 1 : biomeTint[b3 + 2];
    for (let k = 0; k < layers; k++) {
      const u = EDGE + (1 - 2 * EDGE) * fract(sx + R2_X * (k + 1));
      const v = EDGE + (1 - 2 * EDGE) * fract(sz + R2_Z * (k + 1));
      const y = groundAt(x + u, z + v);
      const at = k * n + c;
      // A clump whose ground is unknown (beside an edit: a hollow or a hump the blend does not know) keeps its slot, so
      // every layer stays one clump a grass column, and never grows: its layer is past any tier's.
      const ok = Number.isFinite(y);
      const o = at * ORIGIN_STRIDE, t = at * TINT_STRIDE;
      origins[o] = wx + u; origins[o + 1] = ok ? y : 0; origins[o + 2] = wz + v; origins[o + 3] = ok ? k : HIDDEN_LAYER;
      const value = (hash01(wx, wz, 50 + 2 * k) * 2 - 1) * TINT_VALUE;
      const hue = (hash01(wx, wz, 51 + 2 * k) * 2 - 1) * TINT_HUE;
      tints[t] = mr * (1 + value + hue); tints[t + 1] = mg * (1 + value); tints[t + 2] = mb * (1 + value - hue);
    }
  }
  return { origins, tints, count: n * layers, columns: n, layers };
}

const fract = (v) => v - Math.floor(v);

/** The fallback's clumps on a chunk's cover tile (world/coverTile.js): on every column where its grass is dense enough. */
export function tileClumps(cx, cz, tile, layers = 4) {
  const size = CHUNK_SIZE, last = size - 1;
  const grass = new Uint8Array(size * size);
  for (let i = 0; i < grass.length; i++) grass[i] = tile.shape[i * 4 + 3] > 110 ? 1 : 0;
  const at = (x, z) => tile.height[Math.min(last, Math.max(0, z)) * size + Math.min(last, Math.max(0, x))];
  const groundAt = (lx, lz) => {
    const x0 = Math.floor(lx - 0.5), z0 = Math.floor(lz - 0.5), u = lx - 0.5 - x0, v = lz - 0.5 - z0;
    return (1 - v) * ((1 - u) * at(x0, z0) + u * at(x0 + 1, z0)) + v * ((1 - u) * at(x0, z0 + 1) + u * at(x0 + 1, z0 + 1));
  };
  return meadowClumps({ grass, size, originX: cx * size, originZ: cz * size, groundAt, layers });
}
