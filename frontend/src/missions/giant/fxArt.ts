// fxArt.ts — the pictures the giant's fight is drawn with, painted once in code: one sheet of them, white in what light
// they take and clear where they end, so a corner's colour tints them. Sand clouds, plumes, grains, water, the glow of
// crystal, and the marks that warn of a blow.
import * as THREE from 'three';
import { smoothstep } from '../../utils/maths.ts';

const CELL_PX = 256, ACROSS = 4, DOWN = 5, WIDE = CELL_PX * ACROSS, HIGH = CELL_PX * DOWN;
export const CELL = {
  cloud: 0, cloud2: 1, wisp: 2, plume: 3,
  grains: 4, water: 5, drops: 6, glow: 7,
  rim: 8, shade: 9, crater: 10, ray: 11,
  veil: 12, star: 13, scar: 14, spray: 15,
  crackle: 16, paint: 17,
} as const;
export type Cell = (typeof CELL)[keyof typeof CELL];
const CORNERS: ReadonlyArray<readonly [number, number]> = Array.from({ length: ACROSS * DOWN }, (_, c) => [((c % ACROSS) * CELL_PX + 1.5) / WIDE, (Math.floor(c / ACROSS) * CELL_PX + 1.5) / HIGH]);
/** A cell's corner on the sheet, and its size, a texel and a half in from its edges. */
export const cellAt = (c: Cell): readonly [number, number] => CORNERS[c]!;
export const CELL_U = (CELL_PX - 3) / WIDE, CELL_V = (CELL_PX - 3) / HIGH;

/** `g`, whose own picture is the unit square, with that square laid on cell `c`. */
export function onCell(g: THREE.BufferGeometry, c: Cell): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute, [u, v] = cellAt(c);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * CELL_U, v + uv.getY(i) * CELL_V);
  return g;
}

const hash = (x: number, y: number, k: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise that repeats every `n` cells both ways. */
function noise(x: number, y: number, n: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a: number) => ((a % n) + n) % n, a = hash(w(i), w(j), k), b = hash(w(i + 1), w(j), k), c = hash(w(i), w(j + 1), k), d = hash(w(i + 1), w(j + 1), k);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
/** Four octaves, 0 to 1, over a unit square that tiles. */
const cloudy = (u: number, v: number, n: number, k: number): number => noise(u * n, v * n, n, k) * 0.5 + noise(u * n * 2, v * n * 2, n * 2, k + 1) * 0.26 + noise(u * n * 4, v * n * 4, n * 4, k + 2) * 0.15 + noise(u * n * 8, v * n * 8, n * 8, k + 3) * 0.09;

type Paint = (u: number, v: number) => readonly [light: number, alpha: number];
/** A billow: a heap of round lobes, each lit from above and shaded where it meets the next, frayed at its edge. */
const billow = (k: number, ragged: number): Paint => {
  const lobes = Array.from({ length: 26 }, (_, i) => { const a = hash(i, k, 7) * 6.283, big = i < 9, r = (big ? 0.24 : 0.30) * Math.sqrt(hash(i, k, 8)); return [0.5 + Math.cos(a) * r * 1.2, 0.48 + Math.sin(a) * r * 0.9, big ? 0.15 + 0.06 * hash(i, k, 9) : 0.06 + 0.05 * hash(i, k, 9)] as const; });
  const heap = (u: number, v: number): number => {
    const wu = u + (noise(u * 7, v * 7, 7, k + 5) - 0.5) * 0.07, wv = v + (noise(u * 7, v * 7, 7, k + 6) - 0.5) * 0.07;
    let h = 0;
    for (const [x, y, r] of lobes) { const d = ((wu - x) ** 2 + (wv - y) ** 2) / (r * r); if (d < 1) h = Math.max(h, r * Math.sqrt(1 - d) + 0.12 * r); }
    return h * 5.2;
  };
  return (u, v) => {
    const h = heap(u, v), slope = heap(u, v - 0.02) - heap(u, v + 0.02), n = cloudy(u, v, 6, k + 40);
    const edge = smoothstep(0.5, 0.33, Math.hypot(u - 0.5, v - 0.5) + (n - 0.5) * 0.12);
    return [Math.min(1, Math.max(0.45, 0.72 + slope * 0.30 + (n - 0.5) * 0.85)), smoothstep(0.10, 0.85, h * 0.8 + (n - 0.5) * ragged) * edge];
  };
};
const PAINTS: Partial<Record<Cell, Paint>> = {
  [CELL.cloud]: billow(3, 1.7), [CELL.cloud2]: billow(11, 2.1),
  [CELL.wisp]: (u, v) => { const n = cloudy(u, v, 4, 21); return [0.72 + 0.28 * n, smoothstep(0.42, 0.72, n) * smoothstep(0.5, 0.2, Math.hypot(u - 0.5, v - 0.5)) * 0.8]; },
  [CELL.glow]: (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2; return [1, Math.max(0, 1 - d) ** 2.4 + 0.5 * Math.max(0, 1 - d * 3.2) ** 1.5]; },
  // A ring burnt into sand: a hot seam that wanders, thickens and breaks, embers strewn to either side of it.
  [CELL.rim]: (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, d = Math.hypot(x, y), a = Math.atan2(y, x) / 6.2832 + 0.5, n = cloudy(a, d * 0.4, 16, 31), w = noise(a * 26, 3, 26, 33), r = d + (n - 0.5) * 0.13;
    const thick = 0.022 + 0.045 * w, line = smoothstep(thick, thick * 0.35, Math.abs(r - 0.885)), strewn = smoothstep(0.60, 0.74, noise(u * 46, v * 46, 46, 34)) * smoothstep(0.70, 0.86, r) * smoothstep(1.0, 0.93, r), soot = smoothstep(0.62, 0.88, r) * smoothstep(0.99, 0.9, r) * 0.34;
    return [Math.min(1, 0.42 + 0.6 * Math.max(line, strewn * 0.7)), Math.min(1, Math.max(line, strewn * 0.8, soot)) * smoothstep(1, 0.97, d)];
  },
  // Cracks that glow, spreading through sand from below.
  [CELL.crackle]: (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, d = Math.hypot(x, y), N = 7, px = u * N + (cloudy(u, v, 5, 101) - 0.5) * 1.3, py = v * N + (cloudy(u, v, 5, 105) - 0.5) * 1.3;
    let near = 9, next = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = Math.floor(px) + i, cy = Math.floor(py) + j, e = Math.hypot(cx + hash(cx, cy, 102) - px, cy + hash(cx, cy, 103) - py); if (e < near) { next = near; near = e; } else if (e < next) next = e; }
    const gap = next - near, seam = smoothstep(0.13, 0.02, gap), glow = smoothstep(0.5, 0.0, gap) * 0.36, out = smoothstep(1.0, 0.72, d + (cloudy(u, v, 6, 106) - 0.5) * 0.4);
    return [Math.min(1, 0.35 + 0.65 * seam), Math.min(1, seam + glow) * out];
  },
  [CELL.shade]: (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, n = cloudy(u, v, 7, 51); return [0.75 + 0.25 * n, smoothstep(1, 0.72, d + (n - 0.5) * 0.24) * (0.78 + 0.22 * n)]; },
  // Where something heavy came down: broken sand, darker and damp, cracks running out from it.
  [CELL.crater]: (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, d = Math.hypot(x, y), a = Math.atan2(y, x), n = cloudy(u, v, 8, 61);
    const spoke = Math.abs(Math.sin(a * 5.5 + (cloudy(u, v, 4, 63) - 0.5) * 7)), crack = smoothstep(0.10, 0.02, spoke * (0.35 + d)) * smoothstep(0.98, 0.4, d);
    const pit = smoothstep(0.62, 0.2, d + (n - 0.5) * 0.35), lip = smoothstep(0.42, 0.62, d) * smoothstep(0.86, 0.66, d + (n - 0.5) * 0.3);
    return [Math.min(1, 0.34 + 0.62 * lip * n + 0.12 * n), Math.min(1, pit * 0.75 + crack * 0.85 + lip * 0.55)];
  },
  // A stroke of old paint, along v: thick where the brush went down, worn through to the stone.
  [CELL.paint]: (u, v) => { const n = noise(u * 30, v * 5, 30, 111) * 0.5 + cloudy(u, v, 9, 113) * 0.5, side = Math.abs(u - 0.5) * 2 + (noise(u * 3, v * 9, 9, 114) - 0.5) * 0.3, end = Math.abs(v - 0.5) * 2 + (noise(u * 14, 1.5, 14, 115) - 0.5) * 0.16; return [0.62 + 0.5 * n, smoothstep(0.95, 0.82, side) * smoothstep(1, 0.9, end) * smoothstep(0.22, 0.42, n)]; },
  // Across a beam: hot in the middle, streaming along it. It tiles along v.
  [CELL.ray]: (u, v) => { const d = Math.abs(u - 0.5) * 2, n = noise(u * 9, v * 5, 5, 71) * 0.6 + noise(u * 18, v * 10, 10, 72) * 0.4; return [Math.min(1, 0.55 + 0.6 * smoothstep(0.5, 0.05, d) + 0.3 * n), smoothstep(1, 0.25 + 0.5 * n, d)]; },
  // What stands on a ring's rim: tongues of fire. It tiles along u.
  [CELL.veil]: (u, v) => { const n = noise(u * 9, v * 2.2, 9, 81) * 0.62 + noise(u * 23, v * 4, 23, 82) * 0.38, h = n * 1.3 - 0.24 - v * 0.95; return [0.55 + 0.45 * smoothstep(0.0, 0.4, h), smoothstep(0.0, 0.2, h) * (0.55 + 0.45 * smoothstep(0.0, 0.3, v))]; },
  [CELL.star]: (u, v) => { const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2, d = Math.hypot(x, y); return [1, Math.min(1, Math.max(0, 1 - d) * (0.05 / (x + 0.03) + 0.05 / (y + 0.03)) * 0.6 + Math.max(0, 1 - d * 2.2) ** 2)]; },
  // Sand fused where a beam ran: a bright seam in dark glass. It tiles along v.
  [CELL.scar]: (u, v) => { const n = noise(u * 10, v * 10, 10, 91) * 0.6 + noise(u * 24, v * 24, 24, 92) * 0.4, d = Math.abs(u - 0.5) * 2 + (n - 0.5) * 0.45; return [smoothstep(0.62, 0.1, d) * (0.7 + 0.3 * n) + 0.10, smoothstep(0.98, 0.7, d)]; },
};

/** Grains, drops and streaks: what is thrown, each fleck its own. */
function flecks(g: CanvasRenderingContext2D, cell: Cell): void {
  const n = CELL_PX, r = (i: number, k: number) => hash(i, cell, k);
  g.lineCap = 'round';
  const line = (x: number, y: number, x2: number, y2: number, w: number, l: number, a: number) => { g.strokeStyle = `rgba(${l},${l},${l},${a})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); };
  const soft = (x: number, y: number, s: number, l: number, a: number) => { const k = g.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, `rgba(${l},${l},${l},${a})`); k.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = k; g.fillRect(x - s, y - s, s * 2, s * 2); };
  if (cell === CELL.plume || cell === CELL.water || cell === CELL.spray) {
    const wet = cell === CELL.water, wide = cell === CELL.spray;
    // Thrown up from a foot at the bottom middle: thick there, apart and falling at the top.
    for (let i = 0; i < (wet ? 80 : wide ? 170 : 130); i++) {
      const k = r(i, 1) ** 0.8, y = n * (0.97 - 0.72 * k), x = n * (0.5 + (r(i, 2) - 0.5) * (wide ? 0.72 : 0.16 + 0.5 * k));
      soft(x, y, n * (0.045 + 0.075 * r(i, 3)) * (1.15 - 0.4 * k), (wet ? 205 : 185) + (wet ? 50 : 70) * r(i, 4), (wet ? 0.26 : 0.42) * (1 - 0.62 * k));
    }
    for (let i = 0; i < (wet ? 260 : 760); i++) {
      const k = r(i, 5) ** 0.7, a = (r(i, 6) - 0.5) * (wide ? 1.5 : 1.05), l = n * (0.16 + 0.76 * k), foot = wide ? (r(i, 9) - 0.5) * 0.55 : (r(i, 9) - 0.5) * 0.12;
      const x = n * (0.5 + foot) + Math.sin(a) * l * 0.55, y = n * 0.98 - Math.cos(a) * l, long = wet ? 5 + 20 * r(i, 7) : 2 + 9 * r(i, 7);
      if (y < 5 || x < 5 || x > n - 5) continue;
      line(x, y, x - Math.sin(a) * long * 0.6, y + Math.cos(a) * long, (wet ? 1.1 : 0.7) + (wet ? 2 : 1.5) * r(i, 8) ** 2 * (1 - k * 0.5), 190 + 65 * r(i, 10), 0.9 - 0.4 * k);
    }
    return;
  }
  const wet = cell === CELL.drops;
  for (let i = 0; i < (wet ? 46 : 150); i++) {
    const a = r(i, 1) * 6.283, d = n * 0.45 * Math.sqrt(r(i, 2)), x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, s = (wet ? 2.4 : 1.1) + (wet ? 5 : 2.6) * r(i, 3) ** 3, l = 170 + 85 * r(i, 4);
    g.fillStyle = `rgba(${l},${l},${l},0.95)`; g.beginPath(); g.ellipse(x, y, s, s * (wet ? 1.35 : 0.9), a, 0, 6.283); g.fill();
    if (wet) { g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.arc(x - s * 0.3, y - s * 0.4, s * 0.38, 0, 6.283); g.fill(); }
  }
}

const SOFT: readonly Cell[] = [CELL.cloud, CELL.cloud2, CELL.wisp, CELL.shade, CELL.ray];
let sheet: THREE.DataTexture | null = null, work: Generator<void, THREE.DataTexture> | null = null;
/** Paint a little more of the sheet: it takes a few tenths of a second in all, which one frame has not got. True once it is done. */
export function paintAhead(): boolean {
  if (!sheet) { const { done, value } = (work ??= paintSheet()).next(); if (done) { sheet = value; work = null; } }
  return sheet !== null;
}
/** The sheet itself, one for the page. */
export function fightSheet(): THREE.DataTexture {
  while (!paintAhead());
  return sheet!;
}
function* paintSheet(): Generator<void, THREE.DataTexture> {
  const px = new Uint8Array(WIDE * HIGH * 4), c = document.createElement('canvas'), n = CELL_PX;
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }), light = new Float32Array(n * n), alpha = new Float32Array(n * n);
  for (const cell of Object.values(CELL)) {
    const paint = PAINTS[cell], by = SOFT.includes(cell) ? 2 : 1;
    if (paint) for (let y = 0; y < n; y += by) {
      for (let x = 0; x < n; x += by) [light[y * n + x], alpha[y * n + x]] = paint((x + 0.5) / n, (y + 0.5) / n);
      if (y % 32 === 0) yield;
    }
    else if (g) {
      g.clearRect(0, 0, n, n); flecks(g, cell);
      const d = g.getImageData(0, 0, n, n).data;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = ((n - 1 - y) * n + x) * 4, a = d[o + 3]! / 255; alpha[y * n + x] = a; light[y * n + x] = a > 0.02 ? d[o]! / 255 : 0.85; }
    }
    // What is soft is worked out at every other texel, and between those is what lies between.
    if (by === 2) for (const f of [light, alpha]) {
      for (let y = 0; y < n; y += 2) for (let x = 1; x < n; x += 2) f[y * n + x] = (f[y * n + x - 1]! + f[y * n + Math.min(n - 2, x + 1)]!) / 2;
      for (let y = 1; y < n; y += 2) for (let x = 0; x < n; x++) f[y * n + x] = (f[(y - 1) * n + x]! + f[Math.min(n - 2, y + 1) * n + x]!) / 2;
    }
    const x0 = (cell % ACROSS) * n, y0 = Math.floor(cell / ACROSS) * n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = ((y0 + y) * WIDE + x0 + x) * 4, i = y * n + x; px[o] = px[o + 1] = px[o + 2] = Math.min(255, light[i]! * 255); px[o + 3] = Math.min(255, alpha[i]! * 255); }
    yield;
  }
  const sheet = new THREE.DataTexture(px, WIDE, HIGH, THREE.RGBAFormat, THREE.UnsignedByteType);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true; sheet.anisotropy = 4; sheet.needsUpdate = true;
  return sheet;
}
