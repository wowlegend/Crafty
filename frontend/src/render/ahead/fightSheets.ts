// fightSheets.ts: the two sheets the lights of a fight, and the things that fly in it, are cut from (fight/quads.ts), seven cells side by side.
export const CELL = 128, CELLS = 7;
export const GLOW = 0, LENS = 1, STAR = 2, RING = 3; // the sheet of lights
export const STRAW = 0, SHRED = 1, DISC = 2, LEAF = 3, CLOD = 4, BLADE = 6; // the sheet of things
/** `paint` says how thick a cell is at a place, and, in a pair, how bright. */
function sheet(paint: (cell: number, x: number, y: number) => number | readonly [thick: number, bright: number]) {
  const px = new Uint8Array(CELL * CELLS * CELL * 4);
  for (let c = 0; c < CELLS; c++) for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const o = (j * CELL * CELLS + c * CELL + i) * 4;
    const p = paint(c, ((i + 0.5) / CELL) * 2 - 1, ((j + 0.5) / CELL) * 2 - 1), [thick, bright] = typeof p === 'number' ? [p, 1] : p;
    px[o] = px[o + 1] = px[o + 2] = 255 * Math.min(1, Math.max(0, bright));
    px[o + 3] = 255 * Math.min(1, Math.max(0, thick));
  }
  return px;
}
const noise = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise round a ring, 0 to 1: `n` swells of it in a turn. */
const round = (a: number, n: number, seed: number) => {
  const t = (a / (Math.PI * 2) + 1) % 1 * n, i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f);
  return noise(i % n, seed) * (1 - k) + noise((i + 1) % n, seed) * k;
};
/** The rays of a star: no two as long or as thick, and none at an even turn from the next. */
const RAYS = Array.from({ length: 15 }, (_, k) => ({ a: k * 2.4 + noise(k, 3) * 0.7, long: k < 3 ? 0.98 - k * 0.08 : 0.3 + 0.5 * noise(k, 5) ** 1.5, wide: k < 3 ? 0.022 : 0.01 + 0.014 * noise(k, 7) }));
export const fightLights = () => sheet((c, x, y) => {
  const r = Math.hypot(x, y), edge = Math.max(0, 1 - r);
  if (c === GLOW) return edge ** 2.2;
  if (c === LENS) { const w = Math.max(0, 1 - x * x) ** 1.6; return w <= 0 ? 0 : Math.max(0, 1 - Math.abs(y) / (0.36 * w + 0.02)) ** 1.4; }
  if (c === STAR) {
    let lit = edge ** 6 * 1.2;
    for (const { a, long, wide } of RAYS) {
      const u = (x * Math.cos(a) + y * Math.sin(a)) / long, v = Math.abs(y * Math.cos(a) - x * Math.sin(a));
      if (u > 0 && u < 1) lit += Math.max(0, 1 - v / (wide * (1 - u) + 0.006)) * (1 - u) ** 0.7;
    }
    return lit;
  }
  // A shock in the air: torn, thick here and gone there, with streaks that trail in behind it. An even band was a hoop.
  const a = Math.atan2(y, x), at = 0.8 + 0.07 * (round(a, 9, 1) - 0.5) + 0.035 * (round(a, 31, 2) - 0.5), thick = 0.016 + 0.05 * round(a, 13, 3) ** 1.6, here = Math.min(1, 0.12 + 1.5 * round(a, 11, 4) ** 1.5);
  const front = Math.exp(-(((r - at) / thick) ** 2)), behind = r < at ? Math.exp(-(at - r) * (6 + 12 * round(a, 23, 5))) * round(a, 71, 6) ** 2 * 0.55 : 0;
  return Math.min(1, front + behind) * here * (1 - Math.max(0, r - 0.92) * 12);
});
/** A clod or a chip: a lump cut flat on many sides, each side as bright as it faces the light. */
const FACETS = [0, 1].map((c) => Array.from({ length: 11 }, (_, k) => {
  const a = k * 2.4 + noise(k, c) * 1.4, up = k < 4 ? 0.75 + noise(k, c + 5) * 0.2 : 0.12 + noise(k, c + 7) * 0.4, out = Math.sqrt(1 - up * up), x = Math.cos(a) * out, y = Math.sin(a) * out;
  return [x, y, up, 0.52 + noise(k, c + 9) * 0.2, 0.3 + 0.75 * Math.max(0, x * -0.42 + y * 0.72 + up * 0.55)] as const;
}));
export const fightThings = () => sheet((c, x, y) => {
  const r = Math.hypot(x, y);
  if (c === CLOD || c === CLOD + 1) {
    let high = 9, bright = 0;
    for (const [fx, fy, up, off, lit] of FACETS[c - CLOD]) { const z = (off - fx * x - fy * y) / up; if (z < high) { high = z; bright = lit; } }
    return [high * 9, bright * (0.88 + 0.24 * noise(Math.floor(x * 14), Math.floor(y * 14)))];
  }
  if (c === DISC) return Math.min(1, Math.max(0, 1 - r) * 2.2) ** 1.5;
  if (c === LEAF) { const w = 0.46 * Math.max(0, 1 - x * x) ** 0.8 * (1.15 - 0.35 * x); return Math.abs(y) < w && Math.abs(x) < 0.95 ? (Math.abs(y) < 0.05 ? 0.55 : 1) : 0; }
  if (c === BLADE) { const mid = 0.12 * Math.sin(x * 1.5 + 1); return [Math.abs(y - mid) < 0.13 * (1 - Math.max(0, x)) ** 0.7 && Math.abs(x) < 0.96 ? 1 : 0, y > mid ? 1 : 0.7]; }
  if (c === STRAW) return Math.abs(y) < 0.16 * (1 - 0.5 * Math.abs(x)) && Math.abs(x) < 0.94 ? 1 : 0;
  return Math.abs(y + 0.18 * Math.sin(x * 5)) < 0.5 * (1 - x * x) + 0.12 * noise(Math.floor(x * 6), 3) && Math.abs(x) < 0.9 ? 1 : 0;
});
