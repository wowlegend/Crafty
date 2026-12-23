// The water's two small tiling pictures, made in code once at load: ripples (their slopes and height) and the webs that
// light and foam draw (caustics, lace). Pure arrays here; render/waterNodes.js makes them textures.

export const WATER_TILE = 256;

const rand = (seed: number) => () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;

type Wave = readonly [kx: number, ky: number, phase: number, amp: number];
/**
 * RGBA bytes: r, g the height's slope along x and y (0.5 is flat), b the height, a broad soft patches. A sum of whole-number waves,
 * so it tiles, spread about +x (the wind blows along the tile's x), with crests drawn a little sharper than troughs.
 */
export function rippleTile(size = WATER_TILE, seed = 7) {
  const r = rand(seed);
  const waves: Wave[] = [];
  for (let i = 0; i < 64; i++) {
    const k = 5 + Math.pow(r(), 1.4) * 17;
    const a = (r() + r() - 1) * 1.7;
    const kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k);
    if (!kx && !ky) continue;
    const l = Math.hypot(kx, ky);
    waves.push([kx, ky, r() * Math.PI * 2, 1 / Math.pow(l, 1.1)]);
  }
  const broad: Wave[] = [];
  for (let i = 0; i < 12; i++) {
    const kx = Math.round((r() - 0.5) * 7), ky = Math.round((r() - 0.5) * 7);
    if (kx || ky) broad.push([kx, ky, r() * Math.PI * 2, 1 / Math.hypot(kx, ky)]);
  }
  const h = new Float32Array(size * size), p = new Float32Array(size * size);
  const TAU = Math.PI * 2;
  const field = (list: readonly Wave[], out: Float32Array) => {
    for (const [kx, ky, ph, amp] of list) {
      for (let y = 0; y < size; y++) {
        const py = ph + (TAU * ky * y) / size;
        for (let x = 0; x < size; x++) out[y * size + x] += Math.sin(py + (TAU * kx * x) / size) * amp;
      }
    }
    let m = 0;
    for (const v of out) m += v * v;
    m = Math.sqrt(m / out.length);
    for (let i = 0; i < out.length; i++) out[i] /= m;
  };
  field(waves, h);
  field(broad, p);
  for (let i = 0; i < h.length; i++) h[i] = h[i] + 0.12 * h[i] * h[i]; // sharp crests, broad troughs
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      out[i * 4] = byte(0.5 + (at(x + 1, y) - at(x - 1, y)) * 0.42);
      out[i * 4 + 1] = byte(0.5 + (at(x, y + 1) - at(x, y - 1)) * 0.42);
      out[i * 4 + 2] = byte(0.5 + h[i] * 0.16);
      out[i * 4 + 3] = byte(0.5 + p[i] * 0.2);
    }
  }
  return out;
}

/** Nearest and second nearest distance to a tiling scatter of points, on a grid of `cells`. */
function worley(size: number, cells: number, seed: number) {
  const r = rand(seed);
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
  return (x: number, y: number): [nearest: number, next: number] => {
    const gx = (x / size) * cells, gy = (y / size) * cells;
    const cx = Math.floor(gx), cy = Math.floor(gy);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = (((cy + j) % cells + cells) % cells) * cells + (((cx + i) % cells + cells) % cells);
        const d = Math.hypot(cx + i + px[k] - gx, cy + j + py[k] - gy);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
    }
    return [a, b];
  };
}

/**
 * RGBA bytes: r the caustic web (thin bright threads that swell at their knots), g the foam's lace (1 on its strands, 0
 * in its holes), b fine bubbles, a soft cloudy noise. The points are pushed about by smooth waves first, so no cell reads as a polygon.
 */
export function webTile(size = WATER_TILE, seed = 21) {
  const caustic = worley(size, 7, seed), lace = worley(size, 9, seed + 5), fine = worley(size, 26, seed + 9), soft = worley(size, 5, seed + 13);
  const TAU = Math.PI * 2;
  const out = new Uint8Array(size * size * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU, v = (y / size) * TAU;
      const wx = x + (Math.sin(v * 2 + 1.3) + Math.sin(u * 3 + v * 2) * 0.7 + Math.sin(v * 5 - u) * 0.6) * size * 0.02;
      const wy = y + (Math.sin(u * 2 + 4.1) + Math.sin(v * 3 - u * 2) * 0.7 + Math.sin(u * 5 + v) * 0.6) * size * 0.02;
      const [a, b] = caustic(wx, wy);
      const [c, d] = lace(wx, wy);
      const [e, f] = fine(wx, wy);
      const [g] = soft(wx, wy);
      const i = (y * size + x) * 4;
      const thread = Math.max(0, 1 - (b - a) * 2.4);
      out[i] = byte(Math.pow(thread, 3) * (0.45 + 0.75 * a));
      out[i + 1] = byte(Math.max(0, 1 - (d - c) * 1.5) * 0.75 + Math.min(1, c) * 0.3);
      out[i + 2] = byte(Math.max(0, 1 - (f - e) * 1.8));
      out[i + 3] = byte(1 - Math.min(1, g * 1.1));
    }
  }
  return out;
}
