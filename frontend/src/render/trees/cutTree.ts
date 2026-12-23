// cutTree.ts: a grown tree in the pieces an axe makes of it: the stump, the tree over it, and a length of the trunk. The bark is
// cut clean along a plane and the wood inside is laid over the cut: rings from sapwood to heart, with the splinters of the
// hinge it tore on across the middle. Pure: the tree worker runs it (treeModels.worker.ts).
import type { Grown } from './treeGeometry.ts';
import type { TreeKind } from './growTree.ts';

export type TreePart = 'stump' | 'top' | 'log';
/** Floats a vertex in `place`, bytes in `look`. */
const P = 5, L = 16;
type Rgb = readonly [number, number, number];
/** Fresh wood, linear: under the bark, and at the heart. */
const PALE: Rgb = [0.95, 0.68, 0.36], HEART: Rgb = [0.6, 0.34, 0.14];
const WOODS: Partial<Record<TreeKind, readonly [Rgb, Rgb]>> = {
  birch: [[0.8, 0.66, 0.42], [0.55, 0.38, 0.18]], snag: [[0.42, 0.34, 0.25], [0.2, 0.14, 0.09]], jungle: [[0.66, 0.4, 0.2], [0.34, 0.13, 0.06]],
  pine: [[0.78, 0.52, 0.22], [0.52, 0.24, 0.08]], snowpine: [[0.78, 0.54, 0.26], [0.5, 0.25, 0.1]], coral: [[0.8, 0.55, 0.45], [0.5, 0.25, 0.2]], coralbare: [[0.8, 0.55, 0.45], [0.5, 0.25, 0.2]],
};
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Arrays that grow. */
class Out {
  place: number[] = []; look: number[] = []; index: number[] = [];
  get count() { return this.place.length / P; }
  /** Vertex `i` of `g`, or the point `k` of the way from it to `j`. */
  copy(g: Grown, i: number, j = i, k = 0) {
    for (let c = 0; c < P; c++) this.place.push(g.place[i * P + c] * (1 - k) + g.place[j * P + c] * k);
    for (let c = 0; c < L; c++) this.look.push(Math.round(g.look[i * L + c] * (1 - k) + g.look[j * L + c] * k));
    return this.count - 1;
  }
  /** A point of the wood inside: it faces `n`, in colour `c`, with the bark's own layer read at one spot. */
  wood(x: number, y: number, z: number, n: Rgb, c: Rgb, layer: number) {
    this.place.push(x, y, z, 0.37, 0.61);
    this.look.push(...n.map((v) => Math.round((v * 0.5 + 0.5) * 255)), 0, ...c.map((v) => Math.round(Math.sqrt(v) * 255)), 255, 0, 0, 0, 0, layer, 0, 0, 0);
    return this.count - 1;
  }
  arrays(): Grown { return { place: new Float32Array(this.place), look: new Uint8Array(this.look), index: new Uint16Array(this.index) }; }
}

const mix3 = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** From the rim to the heart: how far out, how far toward the heart's colour, and how much darker the ring is. */
const RINGS = [[1, 0, 0.3], [0.93, 0, 1], [0.72, 0.18, 0.93], [0.52, 0.5, 1], [0.3, 0.72, 0.86], [0, 1, 0.8]] as const;

/** What of `g` is over the height `h` (`up`), or under it, with the wood across the cut. The rim is the bark's own: every edge that
 *  crosses within `girth` of the middle of the cut. */
function half(g: Grown, h: number, up: boolean, girth: number, wood: readonly [Rgb, Rgb]): Grown {
  const out = new Out(), n = g.place.length / P, kept = new Int32Array(n).fill(-1);
  const keep = (i: number) => { if (kept[i] < 0) kept[i] = out.copy(g, i); return kept[i]; };
  const y = (i: number) => g.place[i * P + 1], over = (i: number) => (y(i) >= h) === up, leaf = (i: number) => g.look[i * L + 13] > 127;
  const cross = new Map<number, number>(), rim: number[] = [];
  const meet = (a: number, b: number) => {
    const [i, j] = a < b ? [a, b] : [b, a], key = i * n + j, had = cross.get(key);
    if (had !== undefined) return had;
    const v = out.copy(g, i, j, (h - y(i)) / (y(j) - y(i)));
    cross.set(key, v); rim.push(v);
    return v;
  };
  for (let t = 0; t < g.index.length; t += 3) {
    const tri = [g.index[t], g.index[t + 1], g.index[t + 2]];
    if (leaf(tri[0])) { // a leaf is torn off, not sawn through
      if (((y(tri[0]) + y(tri[1]) + y(tri[2])) / 3 >= h) === up) out.index.push(keep(tri[0]), keep(tri[1]), keep(tri[2]));
      continue;
    }
    const poly: number[] = [];
    for (let c = 0; c < 3; c++) {
      const a = tri[c], b = tri[(c + 1) % 3];
      if (over(a)) poly.push(keep(a));
      if (over(a) !== over(b)) poly.push(meet(a, b));
    }
    for (let c = 2; c < poly.length; c++) out.index.push(poly[0], poly[c - 1], poly[c]);
  }
  // The trunk's own rim, in order round its middle; a root or a limb that crosses further out keeps an open end.
  const at = (v: number) => [out.place[v * P], out.place[v * P + 2]] as const;
  const near = rim.filter((v) => Math.hypot(...at(v)) < girth * 2);
  if (near.length < 3) return out.arrays();
  const mx = near.reduce((s, v) => s + at(v)[0], 0) / near.length, mz = near.reduce((s, v) => s + at(v)[1], 0) / near.length;
  const turn = (v: number) => Math.atan2(at(v)[1] - mz, at(v)[0] - mx);
  const ring = near.map((v) => ({ a: turn(v), x: at(v)[0], z: at(v)[1], v })).sort((p, q) => p.a - q.a).filter((p, i, all) => i === 0 || p.a - all[i - 1].a > 0.02);
  if (ring.length < 3) return out.arrays();
  const layer = out.look[ring[0].v * L + 12], r = ring.reduce((s, p) => s + Math.hypot(p.x - mx, p.z - mz), 0) / ring.length, side = up ? -1 : 1;
  /** The cut's own surface: the bite slopes to the front, the splinters stand along the hinge, the back is rough. Both pieces share it. */
  const rough = (x: number, z: number, out01: number) => {
    const d = (x - mx) / r, inner = Math.min(1, (1 - out01) * 5);
    return inner * r * (d > 0.12 ? -(d - 0.12) * 0.42 : 0.03 * hash(Math.round(z * 97) + Math.round(x * 131)) + (d > -0.3 ? 0.34 * hash(Math.round(z * 57) + 3) ** 2 : 0));
  };
  let last: number[] = [];
  RINGS.forEach(([far, heart, dim], k) => {
    const colour = mix3(wood[0], wood[1], heart), now: number[] = [];
    for (let i = 0; i < (far === 0 ? 1 : ring.length); i++) {
      const p = ring[i], x = mx + (p.x - mx) * far, z = mz + (p.z - mz) * far, d = (x - mx) / r;
      const grain = dim * (0.9 + 0.2 * hash(i * 7 + k * 31)), tilt = d > 0.12 ? 0.36 : 0;
      const n: Rgb = [tilt * side, side * Math.sqrt(1 - tilt * tilt), 0];
      now.push(out.wood(x, h + rough(x, z, far), z, n, [colour[0] * grain, colour[1] * grain, colour[2] * grain], layer));
    }
    for (let i = 0; k > 0 && i < ring.length; i++) {
      const j = (i + 1) % ring.length, a = last[i], b = last[j];
      if (now.length === 1) out.index.push(...(up ? [a, b, now[0]] : [b, a, now[0]]));
      else out.index.push(...(up ? [a, b, now[i], b, now[j], now[i]] : [b, a, now[i], now[j], b, now[i]]));
    }
    last = now;
  });
  return out.arrays();
}

/** Only the wood of `g` within `far` of the line straight up. */
function trunkOnly(g: Grown, far: number): Grown {
  const index: number[] = [];
  for (let t = 0; t < g.index.length; t += 3) {
    let ok = true;
    for (let c = 0; c < 3 && ok; c++) { const i = g.index[t + c]; ok = g.look[i * L + 13] < 128 && Math.hypot(g.place[i * P], g.place[i * P + 2]) < far; }
    if (ok) index.push(g.index[t], g.index[t + 1], g.index[t + 2]);
  }
  return { ...g, index: new Uint16Array(index) };
}

/** `part` of the tree `g` of a kind cut at `[height, girth]` (world/treeCut.ts CUT). A log stands on the ground, its middle on the axis. */
export function cutTree(g: Grown, kind: TreeKind, part: TreePart, [height, girth]: readonly [number, number]): Grown {
  const wood = WOODS[kind] ?? [PALE, HEART];
  if (part !== 'log') return half(g, height, part === 'top', girth, wood);
  const log = half(half(trunkOnly(g, girth * 1.9), height, true, girth, wood), height + LOG_LENGTH(girth), false, girth, wood);
  for (let i = 1; i < log.place.length; i += P) log.place[i] -= height;
  for (let i = 8; i < log.look.length; i += L) log.look.fill(0, i, i + 3);
  return log;
}
/** How long a log is for a trunk of a girth, metres at scale 1. */
export const LOG_LENGTH = (girth: number) => 0.75 + girth * 1.6;
