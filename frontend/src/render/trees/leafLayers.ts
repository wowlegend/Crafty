// The trees' painted texture: one 256 px layer for each kind of leaf cluster, frond and bark, drawn here by arithmetic
// (render/trees/treeModels.worker.ts makes it off the main thread, once). Each texel holds, not a colour, but what the
// tree material (treeNodeMaterial.ts) paints with:
//   R  value: 0.5 is the tree's own colour, below it darker, above it lighter (a leaf's fold, a crack in the bark)
//   G  hue: below 0.5 cooler, above it warmer; on bark, where moss takes
//   B  how much sun comes through (blade 1, rib and twig less)
//   A  a leaf's edge as a distance, 0.5 on the edge, so the cut stays crisp however near the eye
// PURE: no canvas, so the worker and the tests both run it.

export const LAYER_SIZE = 256;
export const LAYERS = ['broad', 'broad2', 'birch', 'maple', 'maple2', 'spray', 'snow', 'jungle', 'frond', 'willow', 'vine', 'acacia', 'twigs',
  'barkOak', 'barkBirch', 'barkPine', 'barkSmooth', 'barkPalm'] as const;
export type LayerName = typeof LAYERS[number];
export const LAYER = Object.freeze(Object.fromEntries(LAYERS.map((n, i) => [n, i]))) as Readonly<Record<LayerName, number>>;
/** Layers from here on are bark: they fill their square and repeat. */
export const FIRST_BARK = LAYER.barkOak;
/** The edge's distance is spread over this many texels each side. */
const EDGE = 9;

/** One size of the texture: every layer's texels, one layer after another. */
export interface LeafLevel { data: Uint8Array<ArrayBuffer>; width: number; height: number }

/** A small seeded generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Half-width of a leaf at `u` (0 stalk to 1 tip), as a share of its length. */
type Blade = (u: number) => number;
const BLADES = {
  // An egg of a leaf with a drawn-out tip.
  ovate: (w: number): Blade => (u) => w * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85) * (1 - 0.25 * u),
  // The oak's, its edge in soft lobes.
  lobed: (w: number): Blade => (u) => w * Math.pow(Math.sin(Math.PI * Math.pow(u, 1.12)), 0.7) * (0.86 + 0.16 * Math.cos(u * 21)),
  slim: (w: number): Blade => (u) => w * Math.sin(Math.PI * Math.pow(u, 0.8)),
  // Round, on a short stalk.
  round: (w: number): Blade => (u) => w * Math.sqrt(Math.max(0, 1 - Math.pow(u * 2 - 1, 2))),
};

class Layer {
  readonly d: Uint8Array;
  readonly r: () => number;
  /** How far inside a leaf's edge each texel lies, in texels. */
  readonly sd: Float32Array;
  constructor(data: Uint8Array, seed: number) {
    this.d = data;
    this.r = rng(seed);
    this.sd = new Float32Array(LAYER_SIZE * LAYER_SIZE).fill(-99);
    for (let i = 0; i < data.length; i += 4) { data[i] = 110; data[i + 1] = 128; data[i + 2] = 200; }
  }

  put(x: number, y: number, sd: number, v: number, h: number, t: number) {
    const i = y * LAYER_SIZE + x;
    if (sd > this.sd[i]) this.sd[i] = sd;
    // Paint a little past the edge, so no filter ever drags in the background.
    if (sd > -2.5 || this.sd[i] === sd) {
      this.d[i * 4] = clamp01(v) * 255; this.d[i * 4 + 1] = clamp01(h) * 255; this.d[i * 4 + 2] = clamp01(t) * 255;
    }
  }

  /** One leaf from (x, y) texels along `ang`, `len` texels long, of shade `v` and hue `h`. */
  leaf(x: number, y: number, ang: number, len: number, blade: Blade | typeof palmate, v: number, h: number, { curl = 0, rib = 1 } = {}) {
    if (blade === palmate) { palmate(this, x, y, ang, len, v, h); return; }
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const x0 = Math.max(0, Math.floor(x - len * 1.1)), x1 = Math.min(LAYER_SIZE - 1, Math.ceil(x + len * 1.1));
    const y0 = Math.max(0, Math.floor(y - len * 1.1)), y1 = Math.min(LAYER_SIZE - 1, Math.ceil(y + len * 1.1));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const u = (dx * ca + dy * sa) / len;
      const s = (-dx * sa + dy * ca) / len + curl * u * u;
      if (u < -0.12 || u > 1.12) continue;
      const w = u <= 0 || u >= 1 ? 0 : (blade as Blade)(u);
      let sd = (w - Math.abs(s)) * len;
      if (u < 0) sd = Math.min(sd, u * len); else if (u > 1) sd = Math.min(sd, (1 - u) * len);
      if (sd < -EDGE) continue;
      // One half of the blade faces the light and the other falls away from it: the fold that makes it a leaf.
      const fold = s > 0 ? 0.09 : -0.08;
      const line = rib * smooth(0.035, 0.0, Math.abs(s)) * (1 - u) * 0.16;
      const side = Math.max(0, Math.sin((u * 7 - Math.abs(s) * 9) * 3.1)) * 0.035 * rib;
      this.put(px, py, sd, v + fold + line - side + (u - 0.5) * 0.18, h + (u - 0.5) * 0.12, 1 - line * 3 - side * 3);
    }
  }

  /** A twig between two points, `r` texels thick at its start. */
  twig(x0: number, y0: number, x1: number, y1: number, r: number, v = 0.22) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= n; i++) {
      const k = i / n, cx = x0 + (x1 - x0) * k, cy = y0 + (y1 - y0) * k, rad = r * (1 - 0.6 * k);
      for (let py = Math.floor(cy - rad - 3); py <= cy + rad + 3; py++) for (let px = Math.floor(cx - rad - 3); px <= cx + rad + 3; px++) {
        if (px < 0 || py < 0 || px >= LAYER_SIZE || py >= LAYER_SIZE) continue;
        const sd = rad - Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        if (sd > this.sd[py * LAYER_SIZE + px]) this.put(px, py, sd, v, 0.75, 0.25);
      }
    }
  }

  finish() {
    for (let i = 0; i < this.sd.length; i++) this.d[i * 4 + 3] = clamp01(0.5 + this.sd[i] / (2 * EDGE)) * 255;
  }
}

/** A mass of leaves lying over each other like shingles: each points outward and down, the upper ones laid last and lit
 *  most, the ones behind dark. A card stands with its top up, so a crown of them hangs as leaves hang. */
interface Leaves { n: number; len: number; blade: Blade | typeof palmate }
function cluster(l: Layer, { n, len, blade, reach = 100, fall = 0.55, jitter = 0.9, curl = 0.2, dark = 0.26, light = 0.7, twigs = 5 }: Leaves & Partial<Record<'reach' | 'fall' | 'jitter' | 'curl' | 'dark' | 'light' | 'twigs', number>>) {
  const c = LAYER_SIZE / 2, leaves: { x: number; y: number; ang: number; L: number; k: number }[] = [];
  for (let t = 0; t < twigs; t++) {
    const a = (t + 0.3 + l.r() * 0.5) / twigs * Math.PI * 2;
    l.twig(c, c, c + Math.cos(a) * reach * 0.7, c + Math.sin(a) * reach * 0.7, 2.2);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + l.r() * 0.7, R = reach * Math.sqrt((i + 0.4) / n) * (0.9 + 0.2 * l.r());
    // The outline is a lumpy, slightly drooping mass, never a disc.
    const lump = 0.84 + 0.16 * Math.sin(a * 3 + 1.3) + 0.1 * Math.sin(a * 5);
    const L = len * (0.72 + 0.5 * l.r());
    const x = c + Math.cos(a) * R * lump * 0.95, y = c + Math.sin(a) * R * lump * 0.9 + 14;
    const ox = Math.cos(a) * (R / reach) + (l.r() - 0.5) * jitter, oy = Math.sin(a) * (R / reach) - fall + (l.r() - 0.5) * jitter;
    leaves.push({ x, y, ang: Math.atan2(oy, ox), L, k: y / LAYER_SIZE + (l.r() - 0.5) * 0.55 });
  }
  leaves.sort((p, q) => p.k - q.k);
  leaves.forEach((f, i) => {
    const near = i / n;
    let L = f.L;
    const tx = f.x + Math.cos(f.ang) * L, ty = f.y + Math.sin(f.ang) * L, out = Math.max(Math.abs(tx - c), Math.abs(ty - c)) - (c - 5);
    if (out > 0) L = Math.max(L * 0.45, L - out);
    l.leaf(f.x, f.y, f.ang, L, blade, dark + (light - dark) * near + (l.r() - 0.5) * 0.12, 0.34 + 0.26 * near + (l.r() - 0.5) * 0.3, { curl: (l.r() - 0.5) * curl * 2 });
  });
}

/** Leaves that hang down strands from the card's top edge. */
function strands(l: Layer, { n, len, blade, step, spread, wander = 10, short = 0.35 }: Leaves & { step: number; spread: number; wander?: number; short?: number }) {
  for (let s = 0; s < n; s++) {
    let x = LAYER_SIZE * ((s + 0.5) / n) + (l.r() - 0.5) * 12;
    // v runs up the card, so a strand starts at the top row and walks down.
    const end = LAYER_SIZE * (0.03 + short * l.r());
    let side = 1, px = x, py = LAYER_SIZE - 2;
    const lean = (l.r() - 0.5) * 0.12, ph = l.r() * 6;
    const depth = l.r();
    for (let y = LAYER_SIZE - 2; y > end; y -= step) {
      const nx = x + Math.sin(y * 0.03 + ph) * wander * (1 - y / LAYER_SIZE) + (LAYER_SIZE - y) * lean;
      l.twig(px, py, nx, y, 1.7, 0.3);
      const L = len * (0.75 + 0.45 * l.r()) * Math.min(1, (y - end) / 40 + 0.5);
      const cx = Math.max(L * 0.7, Math.min(LAYER_SIZE - L * 0.7, nx));
      l.leaf(cx, y, -Math.PI / 2 + side * spread * (0.7 + 0.5 * l.r()), L, blade, 0.36 + depth * 0.26 + (l.r() - 0.5) * 0.12, 0.45 + (l.r() - 0.5) * 0.3, { curl: side * 0.15 });
      side = -side; px = nx; py = y;
    }
  }
}

/** A palmate leaf: five blades from one point. */
function palmate(l: Layer, x: number, y: number, ang: number, len: number, v: number, h: number) {
  for (const [da, k] of [[-1.9, 0.52], [1.9, 0.52], [-0.95, 0.82], [0.95, 0.82], [0, 1]]) l.leaf(x, y, ang + da, len * k, (u: number) => 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.75) * (0.9 + 0.16 * Math.sin(u * 16)), v, h, { rib: 0.7 });
}

/** A conifer's bough, its stem up the card: side twigs in a flat fan, each a brush of needles. */
function spray(l: Layer) {
  const c = LAYER_SIZE / 2;
  const needle = BLADES.slim(0.05);
  const parts: { y: number; side: number; L: number; a: number; k: number }[] = [];
  for (let i = 0; i < 17; i++) {
    const k = i / 17, y = 8 + k * 222;
    for (const side of [-1, 1]) {
      const L = (118 * Math.pow(1 - k, 0.62) * (0.4 + 0.6 * smooth(0, 0.16, k)) + 14) * (0.82 + 0.26 * l.r());
      parts.push({ y: y + l.r() * 7, side, L, a: 0.62 + 0.3 * l.r() + k * 0.16, k });
    }
  }
  parts.push({ y: 214, side: 0, L: 36, a: 0, k: 1 });
  parts.sort((p, q) => q.y - p.y);
  for (const p of parts) {
    const dir = Math.PI / 2 - p.side * p.a;
    const dx = Math.cos(dir), dy = Math.sin(dir), n = Math.max(4, Math.round(p.L / 5.2));
    const v0 = 0.34 + 0.18 * l.r();
    for (let i = 0; i <= n; i++) {
      const q = i / n, x = c + dx * p.L * q, y = p.y + dy * p.L * q, NL = 23 * (1 - 0.45 * q) * (0.8 + 0.4 * l.r());
      for (const s of [-1, 1]) l.leaf(x, y, dir + s * (0.55 + 0.25 * l.r()), NL, needle, v0 + 0.3 * q + 0.06 * s, 0.4 + 0.25 * q, { rib: 0 });
    }
    l.twig(c, p.y, c + dx * p.L, p.y + dy * p.L, 2.6, v0 - 0.02);
    l.leaf(c + dx * p.L * 0.94, p.y + dy * p.L * 0.94, dir, 15, BLADES.slim(0.13), v0 + 0.36, 0.66, { rib: 0 });
  }
  l.twig(c, 0, c, 226, 4, 0.2);
}

/** A palm's frond, its stem up the card. */
function frond(l: Layer) {
  const c = LAYER_SIZE / 2;
  for (let i = 0; i < 38; i++) {
    const k = i / 38, y = 20 + k * 196;
    for (const side of [-1, 1]) {
      const L = 122 * Math.pow(Math.sin(Math.PI * (0.12 + 0.84 * Math.pow(k, 0.9))), 0.6) * (0.92 + 0.12 * l.r());
      l.leaf(c, y, Math.PI / 2 - side * (0.98 - 0.42 * k + (l.r() - 0.5) * 0.12), L, BLADES.slim(0.062), 0.42 + 0.2 * l.r() + side * 0.05, 0.45 + 0.2 * l.r(), { curl: side * 0.06, rib: 0.6 });
    }
  }
  for (const a of [-0.32, -0.14, 0.05, 0.22, 0.38]) l.leaf(c, 196, Math.PI / 2 + a, 52 - 50 * Math.abs(a), BLADES.slim(0.09), 0.56, 0.6, { rib: 0.6 });
  l.twig(c, 0, c, 222, 4.2, 0.62);
}

/** The bare twigs of a dead crown. */
function bareTwigs(l: Layer) {
  const go = (x: number, y: number, a: number, len: number, r: number, depth: number) => {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    l.twig(x, y, ex, ey, r, 0.42 + 0.1 * l.r());
    if (depth > 0) for (let i = 0; i < 3; i++) { const k = 0.35 + 0.3 * i + 0.1 * l.r(); go(x + (ex - x) * k, y + (ey - y) * k, a + (i % 2 ? 1 : -1) * (0.45 + 0.35 * l.r()), len * 0.56, r * 0.6, depth - 1); }
  };
  go(LAYER_SIZE / 2, 0, Math.PI / 2, 142, 6, 3);
}

/** Value noise that repeats every `px` by `py` cells over the unit square. */
type TileNoise = (u: number, v: number, px: number, py: number) => number;
function tileNoise(seed: number): TileNoise {
  const h = (x: number, y: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (u, v, px, py) => {
    const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), m = (a: number, b: number) => ((a % b) + b) % b;
    const a = h(m(i, px), m(j, py)), b = h(m(i + 1, px), m(j, py)), c = h(m(i, px), m(j + 1, py)), d = h(m(i + 1, px), m(j + 1, py));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/** Snow lying along a bough: a drift with a soft, wandering edge that the needles break through. */
function snowPad(l: Layer) {
  const c = LAYER_SIZE / 2, n = tileNoise(5171);
  for (let y = 0; y < LAYER_SIZE; y++) for (let x = 0; x < LAYER_SIZE; x++) {
    const u = x / LAYER_SIZE, v = y / LAYER_SIZE;
    const half = 92 * Math.pow(1 - v, 0.6) * (0.35 + 0.65 * smooth(0, 0.25, v)) * (0.55 + 0.75 * n(u > 0.5 ? 0.2 : 0.7, v, 3, 7)) + 5;
    const holes = (n(u, v, 9, 12) * 0.6 + n(u, v, 21, 25) * 0.4 - 0.3) * 46;
    const sd = Math.min(half - Math.abs(x - c - 10 * Math.sin(v * 9)), holes + 7 - Math.abs(x - c) * 0.14, y - 6, LAYER_SIZE - 14 - y);
    if (sd > -EDGE) l.put(x, y, sd, 0.32 + 0.22 * smooth(0, 14, sd) + 0.08 * (n(u, v, 6, 9) - 0.5), 0.36 + 0.14 * smooth(0, 12, sd), 0.5);
  }
}

type Bark = Extract<LayerName, `bark${string}`>;
/** What a bark's R and G hold at (u, v). */
const BARKS: Readonly<Record<Bark, (n: TileNoise, u: number, v: number) => [value: number, moss: number]>> = {
  // Long plates between deep, wandering cracks.
  barkOak(n, u, v) {
    const wx = u + (n(u, v, 3, 2) - 0.5) * 0.16 + (n(u, v, 6, 7) - 0.5) * 0.05;
    const ridge = Math.abs(((((wx * 6 + n(wx, v, 6, 2) * 1.1) % 1) + 1) % 1) * 2 - 1);
    const breaks = smooth(0.74, 0.9, n(u, v, 6, 14));
    const deep = n(wx, v, 6, 3);
    const crack = smooth(0.8, 1, ridge) * (0.25 + 0.75 * deep) + breaks * 0.3;
    const brush = n(u, v, 24, 5);
    return [0.54 - 0.36 * crack + 0.22 * (brush - 0.5) + 0.14 * (0.5 - ridge) + 0.14 * (n(u, v, 3, 3) - 0.5), n(u, v, 4, 5) * 0.6 + n(u, v, 11, 9) * 0.4];
  },
  // White paper with dark dashes and a few torn black scars.
  barkBirch(n, u, v) {
    const dash = smooth(0.7, 0.84, n(u, v, 5, 46)) * smooth(0.35, 0.6, n(u, v, 4, 7));
    const scar = smooth(0.84, 0.92, n(u, v, 4, 8));
    return [0.58 - 0.4 * dash - 0.5 * scar + 0.1 * (n(u, v, 9, 20) - 0.5), n(u, v, 5, 4)];
  },
  // Stacked scales, warm at their edges.
  barkPine(n, u, v) {
    const wu = u + (n(u, v, 5, 5) - 0.5) * 0.14, wv = v + (n(u, v, 7, 4) - 0.5) * 0.12;
    const row = Math.floor(wv * 9), cu = (((wu * 5 + (row % 2) * 0.5) % 1) + 1) % 1, cv = ((wv * 9) % 1 + 1) % 1;
    const e = Math.min(cu, 1 - cu) * 2, f = Math.min(cv, 1 - cv) * 2;
    const plate = smooth(0.04, 0.34, Math.min(e * 1.1, f));
    return [0.2 + 0.38 * plate + 0.16 * (n(u, v, 12, 12) - 0.5) + 0.06 * cv, n(u, v, 5, 6)];
  },
  // The rain forest's smooth grey, faint rings and long stains.
  barkSmooth(n, u, v) {
    return [0.5 + 0.16 * (n(u, v, 9, 2) - 0.5) + 0.1 * (n(u, v, 3, 12) - 0.5) - 0.12 * smooth(0.7, 0.9, n(u, v, 14, 3)), n(u, v, 4, 3) * 0.65 + n(u, v, 10, 8) * 0.35];
  },
  // The stubs of old fronds, ring over ring.
  barkPalm(n, u, v) {
    const cv = ((v * 8 + (n(u, v, 6, 8) - 0.5) * 0.35) % 1 + 1) % 1;
    return [0.62 - 0.36 * smooth(0.6, 1, cv) - 0.2 * smooth(0.12, 0, cv) + 0.12 * (n(u, v, 26, 8) - 0.5), n(u, v, 5, 5) * 0.6];
  },
};

function paintBark(data: Uint8Array, name: Bark, seed: number) {
  const n = tileNoise(seed);
  for (let y = 0; y < LAYER_SIZE; y++) for (let x = 0; x < LAYER_SIZE; x++) {
    const [v, m] = BARKS[name](n, (x + 0.5) / LAYER_SIZE, (y + 0.5) / LAYER_SIZE);
    const i = (y * LAYER_SIZE + x) * 4;
    data[i] = clamp01(v) * 255; data[i + 1] = clamp01(m) * 255; data[i + 2] = 0; data[i + 3] = 255;
  }
}

const PAINT: Readonly<Record<Exclude<LayerName, Bark>, (l: Layer) => void>> = {
  broad: (l) => cluster(l, { n: 96, len: 41, blade: BLADES.ovate(0.27), reach: 106 }),
  broad2: (l) => cluster(l, { n: 76, len: 45, blade: BLADES.lobed(0.27), jitter: 1.1, reach: 106 }),
  birch: (l) => cluster(l, { n: 92, len: 28, blade: BLADES.ovate(0.35), reach: 112, fall: 0.8, dark: 0.32 }),
  maple: (l) => cluster(l, { n: 66, len: 35, blade: palmate, reach: 106, fall: 0.7 }),
  maple2: (l) => cluster(l, { n: 52, len: 38, blade: palmate, reach: 106, fall: 0.7, jitter: 1.4 }),
  spray, snow: snowPad,
  jungle: (l) => cluster(l, { n: 52, len: 58, blade: BLADES.ovate(0.23), reach: 102, fall: 0.8, jitter: 1.2, curl: 0.3 }),
  frond,
  willow: (l) => strands(l, { n: 8, len: 37, blade: BLADES.slim(0.105), step: 10, spread: 0.42, wander: 14 }),
  vine: (l) => strands(l, { n: 4, len: 34, blade: BLADES.round(0.4), step: 17, spread: 0.9, wander: 22, short: 0.7 }),
  acacia: (l) => {
    for (let t = 0; t < 12; t++) {
      const a = (t + l.r() * 0.6) / 12 * Math.PI * 2, R = 78 + 38 * l.r();
      const ex = 128 + Math.cos(a) * R, ey = 128 + Math.sin(a) * R, v = 0.36 + 0.26 * l.r();
      l.twig(128, 128, ex, ey, 1.8, 0.3);
      for (let i = 1; i < 15; i++) for (const s of [-1, 1]) {
        const k = i / 15;
        l.leaf(128 + (ex - 128) * k, 128 + (ey - 128) * k, a + s * 1.15, 21 * Math.sin(Math.PI * (0.18 + 0.75 * k)), BLADES.round(0.24), v + 0.16 * k + (l.r() - 0.5) * 0.08, 0.4 + 0.3 * l.r(), { rib: 0 });
      }
    }
  },
  twigs: bareTwigs,
};

/** The share of a layer's texels that the cut at the edge keeps. */
function coverage(data: Uint8Array, from: number, count: number) {
  let n = 0;
  for (let i = 0; i < count; i++) if (data[from + i * 4 + 3] > 127.5) n += 1;
  return n / count;
}

const isBark = (name: LayerName): name is Bark => LAYER[name] >= FIRST_BARK;

/**
 * Every layer and its mips. A
 * plain average thins a cut-out as it shrinks, so a far crown goes bald: each leaf level's alpha is lifted until the cut
 * keeps the share of texels the full size keeps.
 */
export function paintLeafLayers(): LeafLevel[] {
  const S = LAYER_SIZE, bytes = S * S * 4;
  const base = new Uint8Array(bytes * LAYERS.length);
  LAYERS.forEach((name, i) => {
    const data = base.subarray(i * bytes, (i + 1) * bytes);
    if (isBark(name)) return paintBark(data, name, 977 + i * 131);
    const l = new Layer(data, 41 + i * 97);
    PAINT[name](l);
    l.finish();
    return undefined;
  });
  const levels: LeafLevel[] = [{ data: base, width: S, height: S }];
  const want = LAYERS.map((_, i) => coverage(base, i * bytes, S * S));
  let prev = levels[0], raw = base;
  while (prev.width > 1) {
    const s = prev.width >> 1, src = prev.width, out = new Uint8Array(s * s * 4 * LAYERS.length);
    for (let l = 0; l < LAYERS.length; l++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let c = 0; c < 4; c++) {
      const o = l * src * src * 4, a = o + (y * 2 * src + x * 2) * 4 + c, b = a + src * 4;
      out[(l * s * s + y * s + x) * 4 + c] = (raw[a] + raw[a + 4] + raw[b] + raw[b + 4] + 2) >> 2;
    }
    const kept = out.slice();
    for (let l = 0; l < FIRST_BARK; l++) {
      const from = l * s * s * 4;
      // Lift the level's alpha by the shift that brings its coverage back.
      let lo = -0.5, hi = 0.5;
      for (let it = 0; it < 10; it++) {
        const mid = (lo + hi) / 2;
        let n = 0;
        for (let i = 0; i < s * s; i++) if (out[from + i * 4 + 3] / 255 + mid > 0.5) n += 1;
        if (n / (s * s) < want[l]) lo = mid; else hi = mid;
      }
      for (let i = 0; i < s * s; i++) kept[from + i * 4 + 3] = clamp01(out[from + i * 4 + 3] / 255 + hi) * 255;
    }
    raw = out;
    prev = { data: kept, width: s, height: s };
    levels.push(prev);
  }
  return levels;
}
