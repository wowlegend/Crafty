// What the drawn water knows of the land under it, on a square grid: how deep it is, how far the shore is, which way it
// runs, and what kind of water it is. Built by world/waterMap.worker.ts from the generator's own columns, read by
// render/waterNodes.js as two small textures. Pure: the caller passes the world's seeded noise.
import { SEA_LEVEL } from './oceanProfile.ts';
import { columnSurface } from './columnSurface.ts';
import { seanessAt } from './waterSwell.ts';
import type { Noise } from './worldNoise.ts';

/** Texels a side of either map. */
export const WATER_MAP_SIZE = 256;
/** Metres a texel: the near map (384 m across) holds the shoreline, the far one (3 km) the lie of the lakes. */
export const WATER_NEAR_STEP = 1.5;
export const WATER_FAR_STEP = 12;
/** Metres from the shore at which the distance stops counting. */
export const SHORE_REACH = 60;

/** The running water's speed, metres a second: a narrow source hurries, a wide mouth hardly moves. */
export const RIVER_SPEED = [2.6, 0.7] as const;

const smooth01 = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** The drawn ground's height at a column (the smooth surface passes through groundY + 0.5). */
const groundTop = (c: { groundY: number }) => c.groundY + 0.5;

const Half = globalThis.Float16Array;
const half = Half
  ? (n: number) => { const f = new Half(n); return { write: f, bits: new Uint16Array(f.buffer) }; }
  : null;
const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
/** A number as half-float bits, for an engine without Float16Array. */
export function toHalf(v: number) {
  _f[0] = v;
  const x = _u[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7bff;
  return sign | (e << 10) | ((x >>> 13) & 0x3ff);
}

/**
 * Signed metres to the waterline from `depth` (positive under water), by sweeping |grad d| = 1 out from the cells the
 * line crosses. Positive in the water, negative on land, capped at SHORE_REACH.
 */
export function shoreDistance(depth: Float32Array, size: number, step: number, out = new Float32Array(depth.length)) {
  const far = SHORE_REACH;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i, d = depth[k], wet = d > 0;
      const l = depth[i > 0 ? k - 1 : k], r = depth[i < size - 1 ? k + 1 : k], u = depth[j > 0 ? k - size : k], b = depth[j < size - 1 ? k + size : k];
      if ((l > 0) !== wet || (r > 0) !== wet || (u > 0) !== wet || (b > 0) !== wet) {
        // The line crosses here: depth over its own slope places it inside the cell.
        const g = Math.hypot((r - l) / 2, (b - u) / 2) / step;
        out[k] = Math.min(step, Math.abs(d) / Math.max(g, 1e-3));
      } else out[k] = far;
    }
  }
  const relax = (i: number, j: number) => {
    const k = j * size + i;
    const a = Math.min(i > 0 ? out[k - 1] : far, i < size - 1 ? out[k + 1] : far);
    const b = Math.min(j > 0 ? out[k - size] : far, j < size - 1 ? out[k + size] : far);
    const m = Math.abs(a - b) >= step ? Math.min(a, b) + step : (a + b + Math.sqrt(2 * step * step - (a - b) * (a - b))) / 2;
    if (m < out[k]) out[k] = m;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) relax(i, j);
    for (let j = 0; j < size; j++) for (let i = size - 1; i >= 0; i--) relax(i, j);
    for (let j = size - 1; j >= 0; j--) for (let i = size - 1; i >= 0; i--) relax(i, j);
    for (let j = size - 1; j >= 0; j--) for (let i = 0; i < size; i++) relax(i, j);
  }
  for (let k = 0; k < out.length; k++) if (depth[k] <= 0) out[k] = -out[k];
  return out;
}

/** The corner (world metres of texel 0,0) of a map centred on (x, z), on the map's own lattice so a rebuild moves nothing. */
export function waterMapOrigin(x: number, z: number, step: number, size = WATER_MAP_SIZE) {
  return { x: (Math.round(x / step) - size / 2) * step, z: (Math.round(z / step) - size / 2) * step };
}

/**
 * One map. `tops`: how high the ground stands over SEA_LEVEL, in tenths of a metre (waterSight.ts). `shape` is RGBA half floats: the ground's depth under SEA_LEVEL, the signed metres to the shore, and the
 * current (x, z) in metres a second. `kind` is RGBA bytes: seaness, cold, swamp, and how dry the land about it is.
 */
export function buildWaterMap(noise2D: Noise, originX: number, originZ: number, step: number, size = WATER_MAP_SIZE) {
  const n = size * size;
  const depth = new Float32Array(n);
  const flow = new Float32Array(n * 2);
  const kind = new Uint8Array(n * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const c = columnSurface(noise2D, originX + i * step, originZ + j * step);
      depth[k] = SEA_LEVEL - groundTop(c);
      const r = c.river, sea = seanessAt(noise2D, originX + i * step, originZ + j * step, c.continent);
      if (r.strength > 0 && r.dist < r.halfWidth * 1.6 + step) {
        const wide = smooth01(4, 14, r.halfWidth);
        const across = Math.min(1, r.dist / Math.max(1, r.halfWidth * 1.6));
        const speed = (RIVER_SPEED[0] + (RIVER_SPEED[1] - RIVER_SPEED[0]) * wide) * (1 - across * across) * r.strength * (1 - smooth01(-0.3, -0.42, c.continent));
        flow[k * 2] = r.flowX * speed; flow[k * 2 + 1] = r.flowZ * speed;
      }
      kind[k * 4] = sea * 255;
      kind[k * 4 + 1] = (1 - smooth01(0.2, 0.36, c.temperature)) * 255;
      kind[k * 4 + 2] = smooth01(0.62, 0.72, c.moisture) * smooth01(0.39, 0.47, c.temperature) * (1 - sea) * 255;
      kind[k * 4 + 3] = (1 - smooth01(0.25, 0.45, c.moisture)) * 255;
    }
  }
  const dist = shoreDistance(depth, size, step), tops = Int16Array.from(depth, (d) => Math.round(d * -10));
  const made = half ? half(n * 4) : null;
  const shape = made ? made.bits : new Uint16Array(n * 4);
  const put = made ? (k: number, v: number) => { made.write[k] = v; } : (k: number, v: number) => { shape[k] = toHalf(v); };
  for (let k = 0; k < n; k++) {
    put(k * 4, depth[k]); put(k * 4 + 1, dist[k]); put(k * 4 + 2, flow[k * 2]); put(k * 4 + 3, flow[k * 2 + 1]);
  }
  return { shape, kind, tops, originX, originZ };
}
