// shards.ts — black glass as it breaks: each piece is a block cut by flat planes, so every face is flat, every edge is sharp and no
// two are alike. A corner knows how far it is from the edge its triangle lies along, which is where glass catches the light. Pure.
export type V3 = readonly [x: number, y: number, z: number];
interface Plane { n: V3; d: number; dice: number }
interface Face { p: V3[]; n: V3; dice: number }

/** A number from 0 to 1 for a key of numbers: scripts/art/placekit.py's own, so that what is drawn stands where the walls do. */
const word = new DataView(new ArrayBuffer(8));
export function rnd(...key: number[]) {
  let h = 2166136261;
  for (const k of key) { word.setFloat64(0, k, true); for (let b = 0; b < 8; b++) h = Math.imul(h ^ word.getUint8(b), 16777619) >>> 0; }
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2545F491) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** What is left of the faces behind a plane, and the new face that it makes. */
function cut(faces: Face[], { n, d, dice }: Plane): Face[] {
  const out: Face[] = [], rim: V3[] = [];
  for (const f of faces) {
    const p: V3[] = [];
    f.p.forEach((a, i) => {
      const b = f.p[(i + 1) % f.p.length], da = dot(a, n) - d, db = dot(b, n) - d;
      if (da <= 0) p.push(a);
      if (da < 0 !== db < 0 && da !== db) {
        const t = da / (da - db), c: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        p.push(c); rim.push(c);
      }
    });
    if (p.length > 2) out.push({ ...f, p });
  }
  if (rim.length < 3) return out;
  const m = [0, 1, 2].map((k) => rim.reduce((s, p) => s + p[k], 0) / rim.length) as unknown as V3;
  const u = Math.abs(n[1]) < 0.9 ? unit(n[2], 0, -n[0]) : unit(0, n[2], -n[1]), v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const at = (p: V3) => { const q: V3 = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; return Math.atan2(dot(q, v), dot(q, u)); };
  rim.sort((a, b) => at(a) - at(b));
  const p = rim.filter((a, i) => { const b = rim[(i + 1) % rim.length]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-4; });
  if (p.length > 2) out.push({ p, n, dice });
  return out;
}
const block = (r: number, low: number, high: number): Face[] => {
  const c = (x: number, y: number, z: number): V3 => [x * r, y ? high : low, z * r];
  const side = (n: V3, ...p: V3[]): Face => ({ p, n, dice: 0.5 });
  return [
    side([1, 0, 0], c(1, 0, 1), c(1, 0, -1), c(1, 1, -1), c(1, 1, 1)), side([-1, 0, 0], c(-1, 0, -1), c(-1, 0, 1), c(-1, 1, 1), c(-1, 1, -1)),
    side([0, 0, 1], c(-1, 0, 1), c(1, 0, 1), c(1, 1, 1), c(-1, 1, 1)), side([0, 0, -1], c(1, 0, -1), c(-1, 0, -1), c(-1, 1, -1), c(1, 1, -1)),
    side([0, 1, 0], c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1)), side([0, -1, 0], c(-1, 0, -1), c(1, 0, -1), c(1, 0, 1), c(-1, 0, 1)),
  ];
};

/** Half as wide as it is at its foot, how high up it is: a blade narrows faster and faster. */
const PROFILE = [[0, 1], [0.34, 0.86], [0.7, 0.55], [1, 0.1]] as const;

export interface Shard {
  at: V3; h: number; r: number;
  /** How far its tip stands from over its foot. */
  lean: readonly [x: number, z: number];
  seed: number; sides?: number; sink?: number; turn?: number;
  /** The way its burning crack looks, and which of the four drawings (veins.ts) it wears; none, and it is cold. */
  vein?: { to: readonly [x: number, z: number]; which: number };
}

/** Everything of one stuff, as it grows. */
export class Pile {
  position: number[] = []; normal: number[] = []; facet: number[] = []; vein: number[] = [];
  get triangles() { return this.position.length / 9; }
  /** A blade, broken to a slant at its tip, its edges chipped. */
  shard({ at, h, r, lean, seed, sides = 6, sink = 3, turn = 0, vein }: Shard) {
    const d = (...k: number[]) => rnd(seed, ...k), flat = 0.8;
    let f = block(r * 1.6, -sink, h * 1.02);
    PROFILE.slice(1).forEach(([t1, w1], band) => {
      const [t0, w0] = PROFILE[band], slope = ((w0 - w1) * r) / ((t1 - t0) * h);
      for (let j = 0; j < sides; j++) {
        const a = ((j + (d(j, 1) - 0.5) * 0.55 + (d(j, band, 2) - 0.5) * 0.22) / sides) * Math.PI * 2 + turn, n = unit(Math.cos(a), slope + (d(j, band, 3) - 0.5) * 0.05, Math.sin(a) / flat);
        const wide = r * w0 * (0.86 + 0.2 * d(j, band, 4));
        f = cut(f, { n, d: n[0] * Math.cos(a) * wide + n[1] * t0 * h + n[2] * Math.sin(a) * wide * flat, dice: d(j, band, 5) });
      }
    });
    // Its tip is broken off at a slant.
    const tip = d(6) * Math.PI * 2, over = unit(Math.cos(tip) * 1.4, 0.7, Math.sin(tip) * 1.4);
    f = cut(f, { n: over, d: over[1] * h * 0.985, dice: d(7) });
    // Flakes struck from its edges, more of them low down, each a face of its own.
    const flakes = Math.round(4 + Math.min(16, h * 0.5));
    for (let k = 0; k < flakes; k++) {
      // Each runs up the blade a little steeper or less steep than the blade itself does: more, and it would take the tip off.
      const a = d(k, 11) * Math.PI * 2, y = h * d(k, 13) ** 1.5 * 0.85, n = unit(Math.cos(a), (r / h) * (0.45 + 0.9 * (y / h) + (d(k, 12) - 0.5) * 0.9), Math.sin(a) / flat);
      let far = -Infinity;
      for (const g of f) for (const p of g.p) far = Math.max(far, dot(p, n));
      f = cut(f, { n, d: far - r * (0.02 + 0.07 * d(k, 14)), dice: d(k, 15) });
    }
    const side = vein && ([-vein.to[1], vein.to[0]] as const);
    for (const g of f) {
      if (g.n[1] < -0.98) continue; // its foot is in the ground
      // It leans by a shear, and its faces with it.
      const move = (p: V3): V3 => [at[0] + p[0] + (lean[0] * p[1]) / h, at[1] + p[1], at[2] + p[2] + (lean[1] * p[1]) / h];
      const n = unit(g.n[0], g.n[1] - (g.n[0] * lean[0] + g.n[2] * lean[1]) / h, g.n[2]);
      const shown = vein ? Math.max(0, g.n[0] * vein.to[0] + g.n[2] * vein.to[1] - 0.1) / 0.9 : 0;
      const veins = (p: V3): number[] => (side ? [(p[0] * side[0] + p[2] * side[1]) / r, p[1] / r, Math.min(1, shown * 2.2), vein!.which] : [0, 0, 0, 0]);
      this.face(g.p.map(move), n, g.dice, g.p.map(veins));
    }
    return this;
  }
  /** A loose piece, `size` across, lying `at` a place; `tall` times as high as it broke. */
  chip(at: V3, size: number, seed: number, tall = 1) {
    const free = tall !== 1; // it lies on nothing, and is cut all round
    let f = block(size, free ? -size : -size * 0.5, size);
    for (let k = 0; k < (free ? 22 : 11); k++) {
      const n = unit(rnd(seed, k, 1) - 0.5, (rnd(seed, k, 2) - (free ? 0.5 : 0.4)) * 0.9, rnd(seed, k, 3) - 0.5);
      f = cut(f, { n, d: size * (0.22 + 0.3 * rnd(seed, k, 4)) * (Math.abs(n[1]) > 0.5 ? 0.6 : 1), dice: rnd(seed, k, 5) });
    }
    for (const g of f) if (free || g.n[1] > -0.7) this.face(g.p.map((p): V3 => [p[0] + at[0], p[1] * tall + at[1], p[2] + at[2]]), unit(g.n[0], g.n[1] / tall, g.n[2]), g.dice, g.p.map(() => [0, 0, 0, 0]));
    return this;
  }
  /** One flat face: a fan about its middle, whose corners there say how far off each edge is. */
  private face(p: V3[], n: V3, dice: number, veins: number[][]) {
    const mean = (of: readonly (readonly number[])[]) => of[0].map((_, k) => of.reduce((s, q) => s + q[k], 0) / of.length);
    const m = mean(p) as unknown as V3, mv = mean(veins);
    p.forEach((a, i) => {
      const j = (i + 1) % p.length, b = p[j], ab = unit(b[0] - a[0], b[1] - a[1], b[2] - a[2]), am: V3 = [m[0] - a[0], m[1] - a[1], m[2] - a[2]], along = dot(am, ab);
      const far = Math.sqrt(Math.max(0, dot(am, am) - along * along));
      for (const [q, e, v] of [[a, 0, veins[i]], [b, 0, veins[j]], [m, far, mv]] as const) { this.position.push(...q); this.normal.push(...n); this.facet.push(e, dice); this.vein.push(...v); }
    });
  }
}
