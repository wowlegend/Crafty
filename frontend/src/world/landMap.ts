// landMap.ts: the whole land as its map draws it (ui/map/LandMapPage.tsx), a square at a time, in the land's worker: every height lit from the north-west, a line at
// each ten metres, every wood as the crowns of its trees, shoals under the sea's face and a white line where it meets the land. The land is asked for at every
// four metres and drawn three times as fine, between those. What of it a player sees is game/seenLand.ts's. The small map at the edge of the screen has a drawing
// of its own (mapTile.ts).
import { climateNoise, surfaceBlockAt } from './climate.ts';
import { BIOME_NAMES, BIOMES, hexToRgb01, type BiomeName, type Rgb } from './biomeTable.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { woodDensity } from './treePlanting.ts';

const STEP_M = 4, NODES = 96, FINE = 3, M = STEP_M / FINE;
/** A square of the map: metres on a side, and the points of its picture, which goes one point past the square on every side, so that two of them meet with no seam. */
export const SQUARE_M = NODES * STEP_M, SQUARE_PX = NODES * FINE + 2, POINT_M = M;

const TINT = Object.fromEntries(BIOME_NAMES.map((n) => [n, hexToRgb01(BIOMES[n].tint)])) as Record<BiomeName, Rgb>;
const ROCK: Rgb = [0.62, 0.62, 0.65], SAND: Rgb = [0.94, 0.86, 0.62], SNOW: Rgb = [0.93, 0.955, 0.99];
const SHOAL: Rgb = [0.38, 0.77, 0.78], SEA: Rgb = [0.12, 0.38, 0.54], DEEP: Rgb = [0.05, 0.19, 0.33], FOAM: Rgb = [0.93, 0.98, 0.97];
const LINE_M = 10;
/** Of a hundred steps of four metres in a thick wood so many hold a crown on the map: fewer than trees, or it is one dark mass. */
const CROWNS = 11;

const hash = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** The square (sx, sz), RGBA, north first. */
export function drawSquare(sx: number, sz: number): Uint8ClampedArray<ArrayBuffer> {
  const EDGE = 3, W = NODES + 2 * EDGE, N = SQUARE_PX, x0 = sx * SQUARE_M, z0 = sz * SQUARE_M, noise = climateNoise();
  const high = new Float32Array(W * W), wet = new Float32Array(W * W), r = new Float32Array(W * W), g = new Float32Array(W * W), b = new Float32Array(W * W), wood = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, x = x0 + (i - EDGE) * STEP_M, z = z0 + (j - EDGE) * STEP_M, h = surfaceBlockAt(x, z);
    const c = h.surfaceBlock === 3 ? ROCK : h.surfaceBlock === 4 ? SAND : h.surfaceBlock === 5 ? SNOW : TINT[h.biome];
    high[o] = h.groundY; r[o] = c[0]; g[o] = c[1]; b[o] = c[2];
    // How far into water, metres and more: the sea by its depth, a river by how near its middle.
    wet[o] = Math.max(SEA_LEVEL - h.groundY, h.river && h.river.strength > 0.5 ? (h.river.halfWidth - h.river.dist) * 0.4 : -9);
    wood[o] = woodDensity(noise, h.surfaceBlock, BIOMES[h.biome].flora, h.surfaceY, x, z);
  }
  const data = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  /** Between the four about (u, v), of `W` a row. */
  let o = 0, fu = 0, fv = 0;
  const at = (u: number, v: number) => { const i = Math.floor(u), j = Math.floor(v); o = j * W + i; fu = u - i; fv = v - j; };
  const of = (a: Float32Array) => (a[o] * (1 - fu) + a[o + 1] * fu) * (1 - fv) + (a[o + W] * (1 - fu) + a[o + W + 1] * fu) * fv;
  const X0 = sx * NODES - EDGE, Z0 = sz * NODES - EDGE;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = (px - 0.5) / FINE + EDGE, v = (py - 0.5) / FINE + EDGE;
    at(u, v);
    const deep = of(wet), ground = of(high);
    // The slope is the four's own, and even from one four to the next.
    const e0 = high[o + 1] - high[o - 1], e1 = high[o + 2] - high[o], e2 = high[o + W + 1] - high[o + W - 1], e3 = high[o + W + 2] - high[o + W];
    const s0 = high[o + W] - high[o - W], s1 = high[o + W + 1] - high[o - W + 1], s2 = high[o + 2 * W] - high[o], s3 = high[o + 2 * W + 1] - high[o + 1];
    const dx = ((e0 * (1 - fu) + e1 * fu) * (1 - fv) + (e2 * (1 - fu) + e3 * fu) * fv) / (2 * STEP_M), dz = ((s0 * (1 - fu) + s1 * fu) * (1 - fv) + (s2 * (1 - fu) + s3 * fu) * fv) / (2 * STEP_M);
    const lit = (dx * 0.62 + dz * 0.62 + 0.72) / Math.hypot(dx, dz, 1) / 0.72;
    let k = 0.96 * Math.min(1.4, Math.max(0.42, 0.25 + 0.75 * lit)) * (0.92 + 0.2 * Math.min(1, Math.max(0, (ground - SEA_LEVEL) / 70))) * (0.97 + 0.06 * hash(px + sx * N, py + sz * N));
    // A line at every ten metres, as wide as the paper asks and not as the hill does.
    const steep = Math.hypot(dx, dz), off = Math.abs(((ground / LINE_M + 0.5) % 1 + 1) % 1 - 0.5) * LINE_M;
    if (steep > 0.05) k *= 1 - 0.17 * (1 - smooth(0.4, 1.1, off / (steep * M)));
    let c: Rgb = [of(r) * k, of(g) * k, of(b) * k];
    if (deep < 0.2 && of(wood) > 0.004) {
      // The crowns of the trees about it, each with its light side and its shadow.
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const q = o + j * W + i, X = X0 + (q % W), Z = Z0 + Math.floor(q / W);
        if (hash(X, Z) > wood[q] * CROWNS || wet[q] > -0.6) continue;
        const cx = (q % W) + (hash(X + 7, Z) - 0.5) * 0.8 - u, cz = Math.floor(q / W) + (hash(X, Z + 7) - 0.5) * 0.8 - v, size = 0.5 + 0.3 * hash(X + 3, Z + 5), far = Math.hypot(cx, cz) / size;
        if (far < 1) { const l = 0.72 + 0.34 * (cx + cz) / size; c = [of(r) * k * l * 0.86, of(g) * k * l * 0.95, of(b) * k * l * 0.86]; }
        else { const d = Math.hypot(cx + 0.36, cz + 0.36) / size; if (d < 1) c = mix(c, [0.05, 0.11, 0.09], 0.34); }
      }
    }
    if (deep > -0.5) {
      const water = deep < 5 ? mix(SHOAL, SEA, smooth(0, 5, deep)) : mix(SEA, DEEP, Math.min(1, (deep - 5) / 16));
      c = mix(c, mix(water, FOAM, 0.75 * (1 - smooth(0.05, 0.75, Math.abs(deep - 0.15)))), smooth(-0.35, 0.15, deep));
    }
    const i = (py * N + px) * 4;
    data[i] = c[0] * 255; data[i + 1] = c[1] * 255; data[i + 2] = c[2] * 255; data[i + 3] = 255;
  }
  return data;
}
