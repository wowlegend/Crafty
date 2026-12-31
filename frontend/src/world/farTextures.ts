// farTextures.ts: the far land's three small repeating textures, computed once by its worker. No image is loaded: a
// painter's cloth of soft noise (blotches, ridges, grain), its slopes for shading rock, and a roof of tree crowns seen
// from above. Each tiles, and each is read at sizes that never line up with one another. Pure.

/** Texels a side of each. */
export const TILE_N = 256;
/** Metres the crown roof spans before it repeats, and crowns a side of it. */
export const ROOF_SPAN = 56;
const ROOF_CROWNS = 9;

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise repeating every `p` cells, about -1 to 1. */
function gradient(x: number, y: number, p: number, seed: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, ways = waysOf(p, seed);
  const i0 = ((x0 % p) + p) % p, i1 = (i0 + 1) % p, j0 = (((y0 % p) + p) % p) * p, j1 = (j0 + p) % (p * p);
  const u = fade(fx), v = fade(fy), o00 = (j0 + i0) * 2, o10 = (j0 + i1) * 2, o01 = (j1 + i0) * 2, o11 = (j1 + i1) * 2;
  const c00 = ways[o00]! * fx + ways[o00 + 1]! * fy, c10 = ways[o10]! * (fx - 1) + ways[o10 + 1]! * fy;
  const c01 = ways[o01]! * fx + ways[o01 + 1]! * (fy - 1), c11 = ways[o11]! * (fx - 1) + ways[o11 + 1]! * (fy - 1);
  const a = c00 + (c10 - c00) * u, b = c01 + (c11 - c01) * u;
  return (a + (b - a) * v) * 1.5;
}
/** Which way the noise climbs at each corner of its `p` by `p` cells, x and y: asked for sixteen texels and more in turn. */
const allWays = new Map<number, Float64Array>();
function waysOf(p: number, seed: number) {
  const key = seed * 65536 + p;
  let ways = allWays.get(key);
  if (!ways) {
    ways = new Float64Array(p * p * 2);
    for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) { const a = hash(i, j, seed) * Math.PI * 2, o = (j * p + i) * 2; ways[o] = Math.cos(a); ways[o + 1] = Math.sin(a); }
    allWays.set(key, ways);
  }
  return ways;
}

/** Octaves of it over the unit square; `ridge` folds each octave into crests. */
export function octaves(u: number, v: number, base: number, count: number, seed: number, ridge = false) {
  let sum = 0, amp = 1, total = 0, p = base;
  for (let o = 0; o < count; o++) {
    const n = gradient(u * p, v * p, p, seed + o * 17);
    sum += (ridge ? 1 - 2 * Math.abs(n) : n) * amp;
    total += amp;
    amp *= 0.5; p *= 2;
  }
  return sum / total;
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** `cloth`: r soft blotches, g ridges, b grain, a another set of blotches; `slope`: r and b's slopes in x and y. */
export function clothTextures() {
  const n = TILE_N, r = new Float32Array(n * n), g = new Float32Array(n * n);
  const cloth = new Uint8Array(n * n * 4), slope = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = j * n + i, u = i / n, v = j / n;
      r[o] = octaves(u, v, 4, 5, 3);
      g[o] = octaves(u, v, 5, 5, 71, true);
      cloth[o * 4] = byte(r[o] * 0.75 + 0.5);
      cloth[o * 4 + 1] = byte(g[o] * 0.5 + 0.5);
      cloth[o * 4 + 2] = byte(octaves(u, v, 24, 3, 131) * 0.75 + 0.5);
      cloth[o * 4 + 3] = byte(octaves(u, v, 3, 4, 211) * 0.8 + 0.5);
    }
  }
  const at = (f: Float32Array, i: number, j: number) => f[((j + n) % n) * n + ((i + n) % n)];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      [r, g].forEach((f, k) => {
        slope[o + k * 2] = byte((at(f, i - 1, j) - at(f, i + 1, j)) * 2.2 + 0.5);
        slope[o + k * 2 + 1] = byte((at(f, i, j - 1) - at(f, i, j + 1)) * 2.2 + 0.5);
      });
    }
  }
  return { cloth, slope };
}

/** What is read from above, layer on layer (world/farLandMaps.ts TOPS). */
export function topTextures() {
  const crowns = roofTexture(), tufts = tuftTexture(), all = new Uint8Array(crowns.length * 2);
  all.set(crowns); all.set(tufts, crowns.length);
  return all;
}

/** The roof of crowns: r and g the crown's normal in x and y, b its height (0 between crowns), a the crown's rank, so a
 *  sparse wood shows only the crowns ranked under its density. */
function roofTexture() {
  const n = TILE_N, out = new Uint8Array(n * n * 4), crowns: { x: number; y: number; r: number; top: number; rank: number }[] = [];
  for (let j = 0; j < ROOF_CROWNS; j++) {
    for (let i = 0; i < ROOF_CROWNS; i++) {
      crowns.push({
        x: (i + 0.15 + 0.7 * hash(i, j, 5)) / ROOF_CROWNS, y: (j + 0.15 + 0.7 * hash(i, j, 6)) / ROOF_CROWNS,
        r: (0.5 + 0.28 * hash(i, j, 7)) / ROOF_CROWNS, top: 0.72 + 0.28 * hash(i, j, 8), rank: hash(i, j, 9),
      });
    }
  }
  for (let o = 0; o < out.length; o += 4) { out[o] = out[o + 1] = byte(0.5); out[o + 3] = 255; }
  const best = new Float64Array(n * n), wrap = (i: number) => ((i % n) + n) % n;
  for (const c of crowns) {
    const reach = c.r * 1.2 * n + 1;
    for (let q = Math.floor(c.y * n - reach); q <= c.y * n + reach; q++) for (let p = Math.floor(c.x * n - reach); p <= c.x * n + reach; p++) {
      const i = wrap(p), j = wrap(q), at = j * n + i;
      let dx = (i + 0.5) / n - c.x, dy = (j + 0.5) / n - c.y;
      dx -= Math.round(dx); dy -= Math.round(dy);
      // Lobed, not round: a crown is a heap of leaf masses.
      const a = Math.atan2(dy, dx), r = c.r * (1 + 0.13 * Math.sin(a * 5 + c.rank * 40) + 0.07 * Math.sin(a * 9 + c.top * 50)), d = Math.hypot(dx, dy) / r;
      if (d >= 1) continue;
      const h = c.top * Math.sqrt(1 - d * d);
      if (h <= best[at]!) continue;
      best[at] = h;
      out[at * 4] = byte((dx / r) * 0.95 * 0.5 + 0.5); out[at * 4 + 1] = byte((dy / r) * 0.95 * 0.5 + 0.5); out[at * 4 + 2] = byte(h); out[at * 4 + 3] = byte(c.rank);
    }
  }
  return out;
}

/** Tufts a side of the tuft picture, about. */
export const TUFT_SIDE = 11;
/** A meadow's tufts from above: fans of blades of every size, the low ones half under the high. r and g the way a blade leans in x
 *  and y, b how far it stands out of what is round it (0 the dark between tufts), a the tuft's own shade. */
export function tuftTexture() {
  const n = TILE_N, high = new Float32Array(n * n), shade = new Float32Array(n * n).fill(0.5), out = new Uint8Array(n * n * 4);
  const wrap = (i: number) => ((i % n) + n) % n;
  const tufts = TUFT_SIDE * TUFT_SIDE * 2.6, cell = n / TUFT_SIDE;
  for (let t = 0; t < tufts; t++) {
    // Few large, many small, and thinner where the slow noise says so.
    const x = hash(t, 1, 41) * n, y = hash(t, 2, 41) * n, big = hash(t, 3, 41) ** 2.2;
    const lush = octaves(x / n, y / n, 2, 2, 307) * 0.8 + 0.5;
    const r = cell * (0.42 + 0.75 * big) * (0.75 + 0.5 * lush), top = 0.45 + 0.4 * big + 0.3 * lush * hash(t, 4, 41), own = hash(t, 5, 41);
    const blades = Math.round(12 + r * 0.9), comb = hash(t, 6, 41) * Math.PI * 2;
    for (let b = 0; b < blades; b++) {
      // The wind has combed them: more lie one way than the other.
      const a0 = ((b + hash(b, t, 7)) / blades) * Math.PI * 2, a = a0 + Math.sin(a0 - comb) * 0.5, bend = (hash(b, t, 8) - 0.5) * 1.3;
      const long = r * (0.6 + 0.55 * hash(b, t, 9)), up = top * (0.75 + 0.35 * hash(b, t, 10));
      for (let s = 0; s <= long; s += 0.6) {
        const k = s / long, w = 1.5 * (1 - k) + 0.7, way = a + bend * k;
        const px = x + Math.cos(way) * s, py = y + Math.sin(way) * s, h = up * (1 - 0.6 * k * k);
        for (let j = Math.floor(py - w); j <= py + w; j++) for (let i = Math.floor(px - w); i <= px + w; i++) {
          const d = Math.hypot(i + 0.5 - px, j + 0.5 - py) / w;
          if (d >= 1) continue;
          const o = wrap(j) * n + wrap(i), here = h * (1 - 0.3 * d * d);
          if (here > high[o]!) { high[o] = here; shade[o] = own * 0.7 + hash(b, t, 11) * 0.3; }
        }
      }
    }
  }
  // What stands round a point takes its sky: a wide mean, in two passes.
  const mean = new Float32Array(n * n), half = new Float32Array(n * n), R = 7;
  const at = (f: Float32Array, i: number, j: number) => f[wrap(j) * n + wrap(i)]!;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -R; k <= R; k++) s += at(high, i + k, j); half[j * n + i] = s / (2 * R + 1); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -R; k <= R; k++) s += at(half, i, j + k); mean[j * n + i] = s / (2 * R + 1); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, q = o * 4;
    // The lean is read over two texels: a single blade's edge would be noise.
    out[q] = byte((at(high, i - 2, j) - at(high, i + 2, j)) * 0.8 + 0.5);
    out[q + 1] = byte((at(high, i, j - 2) - at(high, i, j + 2)) * 0.8 + 0.5);
    out[q + 2] = byte(high[o]! * 0.45 + (high[o]! - mean[o]!) * 0.9 + 0.22);
    out[q + 3] = byte(shade[o]!);
  }
  return out;
}
