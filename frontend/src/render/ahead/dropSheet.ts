// dropSheet.ts: the lights of a drop and of all that the world scatters (drops/light.ts), nine cells side by side.
export const GLOW = 0, HEART = 1, STAR = 2, RING = 3, TAIL = 4, BEAM = 5, HAZE = 6, PUFF = 7, FLAME = 8;
export const CELL = 128, CELLS = 9;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Clouds that repeat every `n` along y. */
const cloud = (x: number, y: number, n: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash(p, ((q % n) + n) % n);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
};
function brightness(cell: number, x: number, y: number): number {
  const r = Math.hypot(x, y), edge = Math.max(0, 1 - r);
  switch (cell) {
    case GLOW: return edge ** 2.4 * 0.9;
    case HEART: return Math.min(1, edge ** 3.2 * 0.6 + Math.exp(-((r / 0.2) ** 2)));
    case STAR: {
      const ray = (u: number, v: number, sharp: number) => Math.max(0, 1 - Math.abs(u)) ** 2 * Math.exp(-Math.abs(v) * sharp * (0.5 + Math.abs(u) * 2));
      return Math.min(1, ray(x, y, 26) + ray(y, x, 26) + 0.35 * ray((x + y) * 0.9, (x - y) * 0.9, 40) + 0.35 * ray((x - y) * 0.9, (x + y) * 0.9, 40) + edge ** 6);
    }
    case RING: return Math.exp(-(((r - 0.82) / 0.06) ** 2)) + (r < 0.82 ? 0.16 * (r / 0.82) ** 3 : 0) * edge * 5;
    case TAIL: return Math.max(0, 1 - Math.abs(x)) ** 1.8 * 0.75 + Math.exp(-((x / 0.16) ** 2)) * 0.4;
    // Threads of light running up, thick in the middle. It repeats along y, so it can be run for ever.
    case BEAM: { const t = (y + 1) * 4; return Math.max(0, 1 - Math.abs(x)) ** 1.7 * (0.35 + 0.9 * cloud(x * 5 + 9, t * 0.5, 4) * cloud(x * 11 + 3, t, 8) + 0.25 * cloud(x * 17, t * 2, 16)); }
    // A lump of dust, thin in places and with no edge of its own.
    case PUFF: return Math.min(1, edge ** 0.8 * Math.max(0, (0.6 * cloud(x * 2.3 + 14, y * 2.3 + 5, 64) + 0.4 * cloud(x * 5.3 + 3, y * 5.3 + 8, 64)) * 2 - 0.3 - r * 0.4));
    // A tongue of fire, its root at the bottom: eaten into from above.
    case FLAME: {
      const h = (y + 1) / 2, wide = 0.62 * Math.max(0, 1 - h) ** 0.75 * Math.min(1, h * 5 + 0.35), sway = 0.16 * Math.sin(h * 5.5) * h, eaten = cloud(x * 2.6 + 21, y * 2.1 + 4, 64) * h * 1.15;
      return Math.max(0, Math.min(1, (wide - Math.abs(x - sway)) * 4.5)) * Math.min(1, h * 6) * Math.max(0, 1 - eaten);
    }
    default: return edge ** 1.3 * (0.45 + 0.75 * cloud(x * 2.2 + 7, y * 2.2 + 9, 64));
  }
}
export function dropSheet() {
  const px = new Uint8Array(CELL * CELLS * CELL * 4);
  for (let c = 0; c < CELLS; c++) for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const v = 255 * Math.min(1, Math.max(0, brightness(c, ((i + 0.5) / CELL) * 2 - 1, ((j + 0.5) / CELL) * 2 - 1)));
    px.fill(v, (j * CELL * CELLS + c * CELL + i) * 4, (j * CELL * CELLS + c * CELL + i) * 4 + 4);
  }
  return px;
}
