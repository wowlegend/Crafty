// The meadow's clumps for one chunk: where each grass clump stands, its layer and its tint. Pure, so the terrain worker
// calls it and node tests drive it. render/Meadow.jsx draws them.
//
// LAYERS. Every grass column holds MEADOW_LAYERS clumps, and the output is stored layer by layer: layer 0 holds one clump
// on every grass column, layer 1 a second, and so on. So the first k layers are an even k clumps a square metre over the
// whole chunk, and the renderer thins the meadow with distance by drawing fewer layers, with no sort and no gaps.
// Within a column the clumps follow a two-dimensional golden-ratio sequence (R2) from a hashed start, so any first k of
// them are spread over the square metre rather than piled in one corner.
import { hash01 } from '../game/grassVariation.js';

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
      origins.set([wx + u, ok ? y : 0, wz + v, ok ? k : HIDDEN_LAYER], at * ORIGIN_STRIDE);
      const value = (hash01(wx, wz, 50 + 2 * k) * 2 - 1) * TINT_VALUE;
      const hue = (hash01(wx, wz, 51 + 2 * k) * 2 - 1) * TINT_HUE;
      tints.set([mr * (1 + value + hue), mg * (1 + value), mb * (1 + value - hue)], at * TINT_STRIDE);
    }
  }
  return { origins, tints, count: n * layers, columns: n, layers };
}

const fract = (v) => v - Math.floor(v);

/**
 * The smooth ground's height at chunk-local (lx, lz): surface nets puts it at the four nearest column centres' heights
 * blended by distance, to within a few centimetres on generated ground. `heightOf(x, z)` is a column's ground height
 * (x and z may be one apron column outside the chunk); it returns NaN for an edited column, which leaves the clump out.
 */
export function blendedGround(heightOf, lx, lz) {
  const fx = lx - 0.5, fz = lz - 0.5;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const u = fx - x0, v = fz - z0;
  return (1 - v) * ((1 - u) * heightOf(x0, z0) + u * heightOf(x0 + 1, z0)) + v * ((1 - u) * heightOf(x0, z0 + 1) + u * heightOf(x0 + 1, z0 + 1));
}

/**
 * The highest smooth-ground triangle over chunk-local (lx, lz) in a chunk's mesh, or NaN where none lies over it: where
 * a clump stands exactly, hollows and humps included. `smooth(t)` says whether the triangle starting at index t is the
 * smooth ground's. A chunk asks this about three thousand times inside the worker's build, so each triangle's
 * barycentric form is solved once and triangles are bucketed by the half-metre cells their footprint touches: a lookup
 * tests a handful of rows of six numbers (a one-metre bucket scanned about fifty triangles a lookup).
 */
const SUB = 2;
export function meshGround({ positions: p, indices: ix }, smooth, size) {
  const n = size * SUB, kept = [];
  for (let t = 0; t < ix.length; t += 3) {
    if (!smooth(t)) continue;
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
    if (Math.abs(d) >= 1e-12) kept.push(t);
  }
  // Per kept triangle: l1 = A1 x + B1 z + C1, l2 = A2 x + B2 z + C2, y = Y0 + l1 (ya - Y0) + l2 (yb - Y0) with Y0 = yc.
  const tri = new Float64Array(kept.length * 9);
  const spans = new Int32Array(kept.length * 4);
  const counts = new Int32Array(n * n + 1);
  for (let k = 0; k < kept.length; k++) {
    const t = kept[k], a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ax = p[a], az = p[a + 2], bx = p[b], bz = p[b + 2], qx = p[c], qz = p[c + 2];
    const d = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
    const A1 = (bz - qz) / d, B1 = (qx - bx) / d, A2 = (qz - az) / d, B2 = (ax - qx) / d;
    const o = k * 9;
    tri[o] = A1; tri[o + 1] = B1; tri[o + 2] = -A1 * qx - B1 * qz;
    tri[o + 3] = A2; tri[o + 4] = B2; tri[o + 5] = -A2 * qx - B2 * qz;
    tri[o + 6] = p[a + 1] - p[c + 1]; tri[o + 7] = p[b + 1] - p[c + 1]; tri[o + 8] = p[c + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, qx) * SUB)), x1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, qx) * SUB));
    const z0 = Math.max(0, Math.floor(Math.min(az, bz, qz) * SUB)), z1 = Math.min(n - 1, Math.floor(Math.max(az, bz, qz) * SUB));
    spans[k * 4] = x0; spans[k * 4 + 1] = x1; spans[k * 4 + 2] = z0; spans[k * 4 + 3] = z1;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) counts[x + z * n + 1]++;
  }
  for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
  const fill = counts.slice(0, n * n), cells = new Int32Array(counts[n * n]);
  for (let k = 0; k < kept.length; k++) {
    for (let z = spans[k * 4 + 2]; z <= spans[k * 4 + 3]; z++) for (let x = spans[k * 4]; x <= spans[k * 4 + 1]; x++) cells[fill[x + z * n]++] = k;
  }
  return (x, z) => {
    const sx = Math.floor(x * SUB), sz = Math.floor(z * SUB);
    if (sx < 0 || sz < 0 || sx >= n || sz >= n) return NaN;
    let best = -Infinity;
    for (let i = counts[sx + sz * n], end = counts[sx + sz * n + 1]; i < end; i++) {
      const o = cells[i] * 9;
      const l1 = tri[o] * x + tri[o + 1] * z + tri[o + 2], l2 = tri[o + 3] * x + tri[o + 4] * z + tri[o + 5];
      if (l1 < -1e-9 || l2 < -1e-9 || 1 - l1 - l2 < -1e-9) continue;
      const y = tri[o + 8] + l1 * tri[o + 6] + l2 * tri[o + 7];
      if (y > best) best = y;
    }
    return best === -Infinity ? NaN : best;
  };
}
