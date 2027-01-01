// coverShapes.ts: what the models of the ground cover are put together from (coverModels.ts on the land, seaModels.ts under the water): a mesh that
// is written corner by corner, leaves, tubes, balls, stems and flower heads. No three import, so a node test can weigh them.
import { CUTS, type Cut } from './cutLeaf.ts';
import { mix } from '../utils/maths.ts';

export const TAU = Math.PI * 2;
/** A place, a direction or a colour in linear light. */
export type V3 = readonly number[];
/** What a corner carries of the wind, the sun, its own glow and the land's colour (the head of this file). */
export type Fx = readonly number[];
export const lin = (h: string) => [1, 3, 5].map((i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const mix3 = (a: V3, b: V3, t: number) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const add = (a: V3, b: V3, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** In aFx's second place, where a leaf says how much sun it lets through: this is stone, painted as stone is. */
export const STONE = -1;
export const UP: V3 = [0, 1, 0];

/** A stream of numbers in [0, 1) of its own for each model. */
export function dice(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.in = (lo: number, hi: number) => lo + (hi - lo) * r();
  r.pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)];
  /** A direction, anywhere on the sphere. */
  r.way = () => { const y = r() * 2 - 1, t = r() * TAU, s = Math.sqrt(1 - y * y); return [s * Math.cos(t), y, s * Math.sin(t)]; };
  return r;
}

export type Dice = ReturnType<typeof dice>;

export const NO_LEAF: V3 = [0.5, 0.5, -1];

export class Mesh {
  p: number[] = []; n: number[] = []; c: number[] = []; f: number[] = []; l: number[] = []; i: number[] = [];
  get count() { return this.p.length / 3; }
  v(p: V3, n: V3, c: V3, tint = 0, fx: Fx = [0, 0, 0, 0], leaf = NO_LEAF) {
    this.l.push(...leaf); this.p.push(...p); this.n.push(...n); this.c.push(...c, tint); this.f.push(...fx);
    return this.count - 1;
  }
  t(a: number, b: number, c: number) { this.i.push(a, b, c); }
  done() {
    return {
      position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), fx: new Float32Array(this.f), leaf: new Float32Array(this.l),
      index: new Uint16Array(this.i), triangles: this.i.length / 3,
    };
  }
}

/**
 * A leaf or petal: a strip from `at` along `way`, `long` metres, its widest `wide` at `belly` of its length, arching
 * toward `droop` as it goes (a share of its length by the tip), creased by `fold`. `from` and `to` colour its two ends;
 * `round` a point it is lit as part of a ball about (a leaf in a bush is lit as the bush is).
 */
export function leaf(m: Mesh, { at, way, side, long, wide, segs = 2, belly = 0.45, droop = 0, fold = 0, from, to, tint = 0, sap = 0.8, bend = 0, bendTo = bend, glow = 0, round = null, blunt = 0, moss = 0, cut = null, own = 0.5, shape: outline = null }: {
  at: V3; way: V3; side?: V3; long: number; wide: number; segs?: number; belly?: number; droop?: number; fold?: number; from: V3; to: V3;
  tint?: number; sap?: number; bend?: number; bendTo?: number; glow?: number; round?: V3 | null; blunt?: number; moss?: number;
  /** Which great leaf is cut from it (cutLeaf.ts), its own dice, and how wide it stands along its length, for one that is not widest at a belly. */
  cut?: Cut | null; own?: number; shape?: ((t: number) => number) | null;
}) {
  const w = unit(way), place = (u: number, t: number) => (cut ? [u, t, -CUTS[cut] - 0.05 - 0.9 * own] : NO_LEAF);
  let s: V3 = side ?? cross(w, UP);
  if (len(s) < 1e-3) s = [1, 0, 0];
  s = unit(s);
  let up = unit(cross(s, w));
  if (up[1] < 0) up = mul(up, -1);
  if (segs === 1) {
    // Two triangles: a lozenge, widest at the belly.
    const point = (t: number, x: number) => {
      const c = add(add(add(at, w, long * t), [0, -1, 0], long * droop * t * t), s, (x * wide) / 2);
      const n = round ? unit(add(up, unit(sub(c, round)), 2.2)) : up;
      return m.v(c, n, mix3(from, to, t), tint, [mix(bend, bendTo, t), sap, glow, moss]);
    };
    const a = point(0, 0), l = point(Math.max(belly, blunt * 0.8), -1), r = point(Math.max(belly, blunt * 0.8), 1), e = point(1, 0);
    m.t(a, r, l); m.t(l, r, e);
    return;
  }
  const ring: number[][] = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const c = add(add(at, w, long * t), [0, -1, 0], long * droop * t * t);
    const tangent = unit(add(w, [0, -1, 0], 2 * droop * t));
    const shape = t < belly ? Math.sin((t / belly) * Math.PI / 2) ** 0.7 : Math.cos(((t - belly) / (1 - belly)) * Math.PI / 2) ** 0.8;
    const full = outline ? outline(t) : k === segs ? blunt : k === 0 ? Math.max(0.18, blunt * 0.4) : shape, half = (wide / 2) * full;
    let n = unit(cross(s, tangent));
    if (n[1] < 0) n = mul(n, -1);
    if (round) n = unit(add(n, unit(sub(c, round)), 2.2));
    const col = mix3(from, to, t);
    const fx = [mix(bend, bendTo, t), sap, glow, moss];
    const lift = mul(up, fold * half);
    if (half < 1e-4) ring.push([m.v(c, n, col, tint, fx, place(0.5, t))]);
    else if (fold) {
      const l = add(add(c, s, -half), lift), r = add(add(c, s, half), lift);
      ring.push([m.v(l, unit(add(n, s, fold * 0.8)), col, tint, fx, place(0.5 - full / 2, t)), m.v(c, n, mul(col, cut ? 1 : 0.9), tint, fx, place(0.5, t)), m.v(r, unit(add(n, s, -fold * 0.8)), col, tint, fx, place(0.5 + full / 2, t))]);
    } else ring.push([m.v(add(c, s, -half), n, col, tint, fx, place(0.5 - full / 2, t)), m.v(add(c, s, half), n, col, tint, fx, place(0.5 + full / 2, t))]);
  }
  for (let k = 0; k < segs; k++) {
    const a = ring[k], b = ring[k + 1];
    if (b.length === 1) for (let j = 0; j + 1 < a.length; j++) m.t(a[j], a[j + 1], b[0]);
    else for (let j = 0; j + 1 < a.length; j++) { m.t(a[j], a[j + 1], b[j]); m.t(a[j + 1], b[j + 1], b[j]); }
  }
}

/** A tube through `path`, its radius and colour by share along it, open at both ends unless `cap`. */
export function tube(m: Mesh, path: readonly V3[], radius: (t: number) => number, colour: (t: number, side: number) => V3, { sides = 5, tint = 0, fx = () => [0, 0, 0, 0], cap = null, bumps = null, bark = null, among = false }: {
  sides?: number; tint?: number; fx?: (t: number, out: V3) => Fx; /** It stands among leaves, and where they draw in before the hero it thins to nothing (coverPropNodeMaterial.ts). */ among?: boolean; cap?: { rim: V3; ring: V3; heart: V3 } | null; bumps?: ((side: number, t: number) => number) | null;
  /** The bark it wears (render/trees/leafLayers.ts): how often that goes round it, and how many metres of it one picture covers. */
  bark?: { layer: number; round: number; tile: number } | null;
} = {}) {
  let s = unit(cross(unit(sub(path[1], path[0])), Math.abs(sub(path[1], path[0])[1]) > 0.9 * len(sub(path[1], path[0])) ? [1, 0, 0] : UP));
  let run = 0;
  const rings = path.map((c: V3, k: number) => {
    const t = k / (path.length - 1);
    if (k) run += len(sub(c, path[k - 1]));
    const w = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
    s = unit(sub(s, mul(w, dot(s, w))));
    const u = cross(w, s), r = radius(t);
    const ring: number[] = [];
    for (let j = 0; j < (bark ? sides + 1 : sides); j++) { // the seam of its bark has two edges
      const a = (j / sides) * TAU, d = add(mul(s, Math.cos(a)), u, Math.sin(a));
      const k2 = bumps ? bumps(j % sides, t) : 1;
      const how = fx(t, d);
      ring.push(m.v(add(c, d, r * k2), d, colour(t, j % sides), tint, among ? [how[0], how[1], -1, how[3]] : how, bark ? [(j / sides) * bark.round, run / bark.tile, bark.layer] : among ? [-r * k2, 0, -1] : NO_LEAF));
    }
    return { ring, c, w, r };
  });
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let j = 0; j < sides; j++) {
      const e = bark ? j + 1 : (j + 1) % sides, a = rings[k].ring[j], b = rings[k].ring[e], c = rings[k + 1].ring[j], d = rings[k + 1].ring[e];
      m.t(a, b, c); m.t(b, d, c);
    }
  }
  if (cap) {
    for (const [e, sign] of [[rings[0], -1], [rings[rings.length - 1], 1]] as const) {
      const n = mul(e.w, sign), on = (j: number, out: number) => { const a = (j / sides) * TAU; return [0.5 + 0.5 * out * Math.cos(a), 0.5 + 0.5 * out * Math.sin(a), -CUTS.rings - 0.05 - 0.9 * ((sides * 0.37 + sign * 0.21 + 1) % 1)]; };
      const rim = e.ring.map((q: number, j) => m.v([m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2]], n, cap.rim, 0, [0, 0, 0, 0], on(j, 1)));
      const mid = e.ring.map((q: number, j) => m.v(add(e.c, sub([m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2]], e.c), 0.8), n, cap.ring, 0, [0, 0, 0, 0], on(j, 0.8)));
      const c = m.v(add(e.c, n, 0.01), n, cap.heart, 0, [0, 0, 0, 0], on(0, 0));
      for (let j = 0; j < sides; j++) {
        const q = (j + 1) % sides;
        const tri = (a: number, b: number, d: number) => (sign > 0 ? m.t(a, b, d) : m.t(a, d, b));
        tri(rim[j], rim[q], mid[j]); tri(rim[q], mid[q], mid[j]); tri(mid[j], mid[q], c);
      }
    }
  }
  return rings;
}

export type Ball = { p: V3[]; f: number[][] };
export const spheres = new Map<number, Ball>();
/** A unit ball's corners and triangles, each side of an icosahedron split `detail` times. */
export function sphere(detail: number): Ball {
  const known = spheres.get(detail);
  if (known) return known;
  const g = (1 + Math.sqrt(5)) / 2;
  const p = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const mids = new Map<string, number>(), next: number[][] = [];
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let i = mids.get(key);
      if (i === undefined) { i = p.length; mids.set(key, i); p.push(unit(add(p[a], p[b]))); }
      return i;
    };
    for (const [a, b, c] of f) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); next.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
    f = next;
  }
  const s = { p, f };
  spheres.set(detail, s);
  return s;
}

/** A ball pushed about by `at(direction)` and coloured by `colour(point, normal)`, its normals those of what it became. */
export function blob(m: Mesh, detail: number, at: (way: V3) => V3, colour: (at: V3, normal: V3, i: number) => V3, { tint = 0, fx = () => [0, 0, 0, 0], keepNormals = false, leaf = undefined }: {
  tint?: number; fx?: (at: V3, normal: V3) => Fx; keepNormals?: boolean; leaf?: V3 | undefined;
} = {}) {
  const { p, f } = sphere(detail);
  const q = p.map((way) => at(way));
  const n: V3[] = q.map(() => [0, 0, 0]);
  for (const [a, b, c] of f) {
    const face = cross(sub(q[b], q[a]), sub(q[c], q[a]));
    for (const k of [a, b, c]) n[k] = add(n[k], face);
  }
  const first = m.count;
  q.forEach((v, k) => { const u = keepNormals ? p[k] : unit(n[k]); m.v(v, u, colour(v, u, k), tint, fx(v, u), leaf); });
  for (const [a, b, c] of f) m.t(first + a, first + b, first + c);
  return { q, n, f, first };
}

export const PETAL_WHITE = lin('#FFFFFF');
export const GREEN = lin('#7FA850'), DEEP = lin('#4E7F43'), PALE = lin('#BFD98A');
export const both = (build: (m: Mesh, near: boolean) => void) => { const near = new Mesh(), far = new Mesh(); build(near, true); build(far, false); return { near: near.done(), far: far.done() }; };

/** A stem from (x, z), leaning, `high` tall: a three-sided tube; answers its top and which way it points there. */
export function stem(m: Mesh, x: number, z: number, high: number, lean: V3, { near = true, r = 0.008, colour = GREEN, segs = near ? 3 : 1, curl = 0, sides = 3, gives = 1.4 }: {
  near?: boolean; r?: number; colour?: V3; segs?: number; curl?: number; sides?: number; /** How far the wind takes its top, for each metre of it. */ gives?: number;
} = {}) {
  const path: V3[] = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    path.push([x + lean[0] * t * t, high * (t - curl * t * t * t), z + lean[1] * t * t]);
  }
  const first = m.count, sideways: V3 = [Math.cos(x * 91 + z * 57), 0, Math.sin(x * 91 + z * 57)];
  // afar, where it is a point wide or less, a sliver
  if (!near && r < 0.005) leaf(m, { at: path[0], way: sub(path[segs], path[0]), side: sideways, long: len(sub(path[segs], path[0])), wide: r * 3, segs: 1, from: mul(colour, 0.7), to: colour, sap: 0.6, bend: 0, bendTo: high * gives });
  else tube(m, path, () => r, (t: number) => mix3(mul(colour, 0.7), colour, t), { sides, fx: (t: number) => [t * t * high * gives, 0.6, 0, 0] });
  // a thing as thin as a blade is lit as the blades round it are, by the sky over them: by its own round side it was a black wire against the sun
  for (let k = first * 3; k < m.n.length; k += 3) { const n = unit([m.n[k] * 0.45, m.n[k + 1] * 0.45 + 0.8, m.n[k + 2] * 0.45]); m.n[k] = n[0]; m.n[k + 1] = n[1]; m.n[k + 2] = n[2]; }
  const top = path[segs], before = path[segs - 1];
  return { top, way: unit(sub(top, before)) };
}

/** A flower's head, afar a `disc` of so many sides: `petals` about `way` at `at`, opened by `open` (0 a cup to 1 flat), with an eye. */
export function head(m: Mesh, { at, way, petals, long, wide, open, from, to, eye, eyeSize, tint = 1, bend, near, droop = 0, glow = 0, segs = near ? 2 : 1, start = 0, disc = 0 }: {
  at: V3; way: V3; petals: number; long: number; wide: number; open: number; from: V3; to: V3; eye: V3 | null; eyeSize: number; tint?: number;
  bend: number; near: boolean; droop?: number; glow?: number; segs?: number; start?: number; disc?: number;
}) {
  const a = unit(Math.abs(way[1]) > 0.95 ? cross(way, [1, 0, 0]) : cross(way, UP)), b = cross(way, a);
  if (disc) {
    const heart = m.v(at, way, eye ? mix3(to, eye, 0.55) : from, tint, [bend, 0.85, glow, 0]), rim = Array.from({ length: disc }, (_, k) => {
      const t = start + (k / disc) * TAU, out = add(mul(a, Math.cos(t)), b, Math.sin(t));
      return m.v(add(add(at, out, long * open), way, long * (1 - open)), unit(add(way, out, 0.3 - open * 0.3)), to, tint, [bend, 0.85, glow, 0]);
    });
    rim.forEach((v, k) => m.t(heart, v, rim[(k + 1) % disc]));
    return;
  }
  for (let k = 0; k < petals; k++) {
    const t = start + (k / petals) * TAU;
    const out = add(mul(a, Math.cos(t)), b, Math.sin(t));
    const dir = unit(add(mul(out, open), way, 1 - open));
    leaf(m, {
      at: add(at, out, eyeSize * 0.6), way: dir, side: cross(dir, unit(add(way, out, -0.2))), long, wide, segs, belly: 0.62, droop, from, to,
      tint, sap: 0.85, bend, blunt: near ? 0.45 : 0.6, glow,
    });
  }
  if (!eye) return;
  const c = m.v(add(at, way, eyeSize * 0.7), way, mul(eye, 1.15), 0, [bend, 0.2, 0, 0]);
  const ring: number[] = [];
  const n = near ? 6 : 4;
  for (let k = 0; k < n; k++) {
    const t = (k / n) * TAU, out = add(mul(a, Math.cos(t)), b, Math.sin(t));
    ring.push(m.v(add(add(at, out, eyeSize), way, eyeSize * 0.15), unit(add(out, way)), mul(eye, 0.8), 0, [bend, 0.2, 0, 0]));
  }
  for (let k = 0; k < n; k++) m.t(ring[k], ring[(k + 1) % n], c);
}

/** Flowers standing about the origin, `n` of them within `spread`. */
export function posy(seed: number, n: number, spread: number, one: (m: Mesh, near: boolean, r: Dice, x: number, z: number) => void) {
  return both((m, near) => {
    const r = dice(seed);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + r.in(-0.5, 0.5), d = spread * Math.sqrt(r.in(0.05, 1));
      one(m, near, dice(seed * 31 + k), Math.cos(a) * d, Math.sin(a) * d);
    }
  });
}
export const tuftLeaves = (m: Mesh, near: boolean, r: Dice, x: number, z: number, n: number, long: number, wide: number, colour = GREEN) => {
  for (let k = 0; k < (near ? n : Math.ceil(n / 2)); k++) {
    const a = r() * TAU, tilt = r.in(0.35, 0.9);
    leaf(m, { at: [x, 0, z], way: [Math.cos(a) * tilt, 1 - tilt * 0.6, Math.sin(a) * tilt], long: long * r.in(0.7, 1.15), wide, segs: near ? 3 : 1, droop: 0.3, from: mul(colour, 0.62), to: colour, sap: 0.8, bendTo: 0.12 });
  }
};
