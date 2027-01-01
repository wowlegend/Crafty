// smoke.ts: the noise that fire and dust are torn by, and four billows of dust.
export const GRAIN_SIDE = 256;
/** How many of the noise's own steps the picture holds before it repeats. */
export const SPAN = 32;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise 0 to 1 that repeats every `n` steps. */
function smooth(x: number, y: number, n: number, salt: number) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const at = (a: number, b: number) => hash((a % n) + salt, (b % n) + salt * 1.7);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** Into `out`: how far a place is from the nearest crack, and which piece it lies in, of a dried bed of `n` cells a side that repeats, 0 on it. */
function cracks(x: number, y: number, n: number, out: { far: number; piece: number }) {
  const i = Math.floor(x), j = Math.floor(y);
  let first = 9, second = 9;
  for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
    const u = (a + n) % n, v = (b + n) % n, d = Math.hypot(a + hash(u + 11, v) - x, b + hash(u, v + 23) - y);
    if (d < first) { second = first; first = d; out.piece = hash(u + 5, v + 41); } else if (d < second) second = d;
  }
  out.far = Math.min(1, second - first);
}

/** Red: one layer of noise. Green: three of them, each finer and fainter. Blue: cracks, two steps of the noise apart. Alpha: which piece between them it is. All by a place over `SPAN`. */
export function grain() {
  const data = new Uint8Array(GRAIN_SIDE * GRAIN_SIDE * 4), bed = { far: 0, piece: 0 };
  for (let j = 0, k = 0; j < GRAIN_SIDE; j++) for (let i = 0; i < GRAIN_SIDE; i++, k += 4) {
    const x = ((i + 0.5) / GRAIN_SIDE) * SPAN, y = ((j + 0.5) / GRAIN_SIDE) * SPAN, one = smooth(x, y, SPAN, 0);
    data[k] = one * 255;
    data[k + 1] = (one * 0.55 + smooth(x * 2, y * 2, SPAN * 2, 7) * 0.3 + smooth(x * 4, y * 4, SPAN * 4, 3) * 0.15) * 255;
    cracks(x / 2, y / 2, SPAN / 2, bed);
    data[k + 2] = bed.far * 255;
    data[k + 3] = bed.piece * 255;
  }
  return data;
}

const CELL = 128;
export const BILLOWS_SIDE = CELL * 2;
/** Four billows, two by two. Red and green: which way the surface faces, across and up. Blue: how far it stands out. Alpha: how thick it is. */
export function billows() {
  const side = BILLOWS_SIDE, px = new Uint8Array(side * side * 4), high = new Float32Array(CELL * CELL), thick = new Float32Array(CELL * CELL);
  let seed = 7;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let cell = 0; cell < 4; cell++) {
    high.fill(0); thick.fill(0);
    for (let k = 0; k < 46; k++) {
      // Wider than it is high, and flat below: a few great lobes low in the middle, many small ones heaped on them and trailing off to the sides.
      const big = k < 7, a = R() * 6.283, off = Math.sqrt(R()), r = big ? 0.24 + R() * 0.14 : 0.07 + R() * 0.13;
      const x = Math.cos(a) * off * (big ? 0.42 : 0.74), y = (Math.sin(a) * off * (big ? 0.2 : 0.42) - 0.1) * (1 - Math.abs(x) * 0.4), z = big ? 0 : (R() - 0.2) * 0.26;
      const from = (v: number) => Math.max(0, Math.floor(((v - r + 1) / 2) * CELL)), to = (v: number) => Math.min(CELL - 1, Math.ceil(((v + r + 1) / 2) * CELL));
      for (let j = from(y); j <= to(y); j++) for (let i = from(x); i <= to(x); i++) {
        const dx = ((i + 0.5) / CELL) * 2 - 1 - x, dy = ((j + 0.5) / CELL) * 2 - 1 - y, up = r * r - dx * dx - dy * dy;
        if (up <= 0) continue;
        const h = Math.sqrt(up), o = j * CELL + i, top = z + h + 0.3;
        high[o] = Math.max(high[o], top) + 0.06 * Math.min(high[o], top); // where two lobes meet the crease is soft
        thick[o] += h;
      }
    }
    const at = (i: number, j: number) => high[Math.min(CELL - 1, Math.max(0, j)) * CELL + Math.min(CELL - 1, Math.max(0, i))];
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const o = ((j + (cell >> 1) * CELL) * side + i + (cell & 1) * CELL) * 4, x = ((i + 0.5) / CELL) * 2 - 1, y = ((j + 0.5) / CELL) * 2 - 1;
      const w = Math.min(1, thick[j * CELL + i] * 4); // out past its rim it faces outward, so nothing dark is blended in there
      let nx = (at(i - 2, j) - at(i + 2, j)) * CELL / 8 * w * 0.6 + x * 0.5, ny = (at(i, j - 2) - at(i, j + 2)) * CELL / 8 * w * 0.6 + y * 0.5;
      const l = Math.hypot(nx, ny, 0.75); nx /= l; ny /= l;
      px[o] = (nx * 0.5 + 0.5) * 255; px[o + 1] = (ny * 0.5 + 0.5) * 255; px[o + 2] = Math.min(1, high[j * CELL + i]) * 255; px[o + 3] = (1 - Math.exp(-thick[j * CELL + i] * 2.6)) * 255;
    }
  }
  return px;
}
