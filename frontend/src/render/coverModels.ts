// The models of world/coverKinds.ts, built in code when the cover's chunk loads: petals, leaves, stems and stones, each
// painted by vertex. A model stands on the origin with y up, in metres. Per vertex:
//   position, normal
//   color  r g b in linear light, and how much of the thing's own tint it takes (petals all of it, stems none)
//   aLeaf  for a card that wears a leafy twig (render/trees/leafLayers.ts): its place in the picture and which one; -1 for all else
//   aFx    how far the wind carries it, how much sun shines through it, how much it glows at night, and how far the
//          land's own colour (moss, snow, sand) may lie on it
// Each builder answers { near, far }: the model up close and a lighter one for `lod` metres and beyond. No three import,
// so a node test can weigh them.

import type { CoverName } from '../world/coverKinds.ts';
import { LAYER } from './trees/leafLayers.ts';
import { CARD } from './trees/growTree.ts';
import { twigWords } from './sward/twigs.ts';
import { CUTS, type Cut } from './cutLeaf.ts';

const TAU = Math.PI * 2;
/** A place, a direction or a colour in linear light. */
type V3 = readonly number[];
/** What a corner carries of the wind, the sun, its own glow and the land's colour (the head of this file). */
type Fx = readonly number[];
const lin = (h: string) => [1, 3, 5].map((i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: V3, b: V3, t: number) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const add = (a: V3, b: V3, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** In aFx's second place, where a leaf says how much sun it lets through: this is stone, painted as stone is. */
const STONE = -1;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const UP: V3 = [0, 1, 0];

/** A stream of numbers in [0, 1) of its own for each model. */
function dice(seed: number) {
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

type Dice = ReturnType<typeof dice>;

const NO_LEAF: V3 = [0.5, 0.5, -1];

class Mesh {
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
function leaf(m: Mesh, { at, way, side, long, wide, segs = 2, belly = 0.45, droop = 0, fold = 0, from, to, tint = 0, sap = 0.8, bend = 0, bendTo = bend, glow = 0, round = null, blunt = 0, moss = 0, cut = null, own = 0.5, shape: outline = null }: {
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
function tube(m: Mesh, path: readonly V3[], radius: (t: number) => number, colour: (t: number, side: number) => V3, { sides = 5, tint = 0, fx = () => [0, 0, 0, 0], cap = null, bumps = null, bark = null }: {
  sides?: number; tint?: number; fx?: (t: number, out: V3) => Fx; cap?: { rim: V3; ring: V3; heart: V3 } | null; bumps?: ((side: number, t: number) => number) | null;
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
      ring.push(m.v(add(c, d, r * k2), d, colour(t, j % sides), tint, fx(t, d), bark ? [(j / sides) * bark.round, run / bark.tile, bark.layer] : NO_LEAF));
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
      const n = mul(e.w, sign);
      const rim = e.ring.map((q: number) => m.v([m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2]], n, cap.rim, 0, [0, 0, 0, 0]));
      const mid = e.ring.map((q: number) => m.v(add(e.c, sub([m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2]], e.c), 0.55), n, cap.ring, 0, [0, 0, 0, 0]));
      const c = m.v(add(e.c, n, 0.01), n, cap.heart, 0, [0, 0, 0, 0]);
      for (let j = 0; j < sides; j++) {
        const q = (j + 1) % sides;
        const tri = (a: number, b: number, d: number) => (sign > 0 ? m.t(a, b, d) : m.t(a, d, b));
        tri(rim[j], rim[q], mid[j]); tri(rim[q], mid[q], mid[j]); tri(mid[j], mid[q], c);
      }
    }
  }
  return rings;
}

type Ball = { p: V3[]; f: number[][] };
const spheres = new Map<number, Ball>();
/** A unit ball's corners and triangles, each side of an icosahedron split `detail` times. */
function sphere(detail: number): Ball {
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
function blob(m: Mesh, detail: number, at: (way: V3) => V3, colour: (at: V3, normal: V3, i: number) => V3, { tint = 0, fx = () => [0, 0, 0, 0], keepNormals = false }: {
  tint?: number; fx?: (at: V3, normal: V3) => Fx; keepNormals?: boolean;
} = {}) {
  const { p, f } = sphere(detail);
  const q = p.map((way) => at(way));
  const n: V3[] = q.map(() => [0, 0, 0]);
  for (const [a, b, c] of f) {
    const face = cross(sub(q[b], q[a]), sub(q[c], q[a]));
    for (const k of [a, b, c]) n[k] = add(n[k], face);
  }
  const first = m.count;
  q.forEach((v, k) => { const u = keepNormals ? p[k] : unit(n[k]); m.v(v, u, colour(v, u, k), tint, fx(v, u)); });
  for (const [a, b, c] of f) m.t(first + a, first + b, first + c);
  return { q, n, f, first };
}

const PETAL_WHITE = lin('#FFFFFF');
const GREEN = lin('#7FA850'), DEEP = lin('#4E7F43'), PALE = lin('#BFD98A');
const both = (build: (m: Mesh, near: boolean) => void) => { const near = new Mesh(), far = new Mesh(); build(near, true); build(far, false); return { near: near.done(), far: far.done() }; };

/** A stem from (x, z), leaning, `high` tall: a three-sided tube; answers its top and which way it points there. */
function stem(m: Mesh, x: number, z: number, high: number, lean: V3, { near = true, r = 0.008, colour = GREEN, segs = near ? 3 : 1, curl = 0, sides = 3 }: {
  near?: boolean; r?: number; colour?: V3; segs?: number; curl?: number; sides?: number;
} = {}) {
  const path: V3[] = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    path.push([x + lean[0] * t * t, high * (t - curl * t * t * t), z + lean[1] * t * t]);
  }
  const first = m.count, sideways: V3 = [Math.cos(x * 91 + z * 57), 0, Math.sin(x * 91 + z * 57)];
  // afar, where it is a point wide or less, a sliver
  if (!near && r < 0.005) leaf(m, { at: path[0], way: sub(path[segs], path[0]), side: sideways, long: len(sub(path[segs], path[0])), wide: r * 3, segs: 1, from: mul(colour, 0.7), to: colour, sap: 0.6, bend: 0, bendTo: high * 1.4 });
  else tube(m, path, () => r, (t: number) => mix3(mul(colour, 0.7), colour, t), { sides, fx: (t: number) => [t * t * high * 1.4, 0.6, 0, 0] });
  // a thing as thin as a blade is lit as the blades round it are, by the sky over them: by its own round side it was a black wire against the sun
  for (let k = first * 3; k < m.n.length; k += 3) { const n = unit([m.n[k] * 0.45, m.n[k + 1] * 0.45 + 0.8, m.n[k + 2] * 0.45]); m.n[k] = n[0]; m.n[k + 1] = n[1]; m.n[k + 2] = n[2]; }
  const top = path[segs], before = path[segs - 1];
  return { top, way: unit(sub(top, before)) };
}

/** A flower's head, afar a `disc` of so many sides: `petals` about `way` at `at`, opened by `open` (0 a cup to 1 flat), with an eye. */
function head(m: Mesh, { at, way, petals, long, wide, open, from, to, eye, eyeSize, tint = 1, bend, near, droop = 0, glow = 0, segs = near ? 2 : 1, start = 0, disc = 0 }: {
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
function posy(seed: number, n: number, spread: number, one: (m: Mesh, near: boolean, r: Dice, x: number, z: number) => void) {
  return both((m, near) => {
    const r = dice(seed);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + r.in(-0.5, 0.5), d = spread * Math.sqrt(r.in(0.05, 1));
      one(m, near, dice(seed * 31 + k), Math.cos(a) * d, Math.sin(a) * d);
    }
  });
}
const tuftLeaves = (m: Mesh, near: boolean, r: Dice, x: number, z: number, n: number, long: number, wide: number, colour = GREEN) => {
  for (let k = 0; k < (near ? n : Math.ceil(n / 2)); k++) {
    const a = r() * TAU, tilt = r.in(0.35, 0.9);
    leaf(m, { at: [x, 0, z], way: [Math.cos(a) * tilt, 1 - tilt * 0.6, Math.sin(a) * tilt], long: long * r.in(0.7, 1.15), wide, segs: near ? 3 : 1, droop: 0.3, from: mul(colour, 0.62), to: colour, sap: 0.8, bendTo: 0.12 });
  }
};

/** Among thick grass a flower is a small, fine thing and there are many: each head some centimetres across, on a stem as thin as a blade, no two as high. */
const daisy = () => posy(3, 11, 0.46, (m, near, r, x, z) => {
  const h = r.in(0.3, 0.58);
  const { top, way } = stem(m, x, z, h, [r.in(-0.09, 0.09), r.in(-0.09, 0.09)], { near, r: 0.0034 });
  const size = r.in(0.8, 1.15);
  head(m, { at: top, way: unit(add(way, [r.in(-0.55, 0.55), 0.6, r.in(-0.55, 0.55)])), petals: near ? 15 : 6, long: (near ? 0.036 : 0.062) * size, wide: (near ? 0.0125 : 0.036) * size, open: r.in(0.84, 0.97), droop: r.in(0, 0.3), from: mul(PETAL_WHITE, 0.8), to: PETAL_WHITE, eye: lin('#F5B820'), eyeSize: 0.0125 * size, bend: h * h * 1.4, near, start: r(), disc: near ? 0 : 6 });
  if (near && r() < 0.6) tuftLeaves(m, near, r, x, z, 2, 0.13, 0.016);
});

const poppy = () => posy(5, 6, 0.44, (m, near, r, x, z) => {
  const h = r.in(0.4, 0.74), lean: V3 = [r.in(-0.12, 0.12), r.in(-0.12, 0.12), 0];
  if (near && r() < 0.3) { // still a bud, which hangs its head
    const { top } = stem(m, x, z, h * 0.8, lean, { near, r: 0.0034, curl: 0.22 });
    leaf(m, { at: top, way: [0.25, -1, 0.1], long: 0.034, wide: 0.02, segs: 2, belly: 0.5, blunt: 0.2, from: GREEN, to: DEEP, bend: h * h, sap: 0.3 });
    leaf(m, { at: top, way: [0.25, -1, 0.1], side: [0, 0, 1], long: 0.034, wide: 0.02, segs: 2, belly: 0.5, blunt: 0.2, from: GREEN, to: DEEP, bend: h * h, sap: 0.3 });
    return;
  }
  const { top, way } = stem(m, x, z, h, lean, { near, r: 0.0036 });
  const up = unit(add(way, [r.in(-0.45, 0.45), 0.5, r.in(-0.45, 0.45)])), size = r.in(0.85, 1.2), open = r.in(0.42, 0.72), bend = h * h * 1.4;
  // Two pairs of broad crumpled petals, the outer over the inner, black at the heart.
  for (const [k, wide] of (near ? [[0, 0.074], [1, 0.064]] : [[0, 0.09]]) as [number, number][]) {
    head(m, { at: add(top, up, k * 0.004), way: unit(add(up, [r.in(-0.12, 0.12), 0, r.in(-0.12, 0.12)])), petals: near ? 3 : 4, long: (near ? 0.052 : 0.06) * size, wide: wide * size, open: open - k * 0.12, droop: -0.3, segs: near ? 3 : 1, from: mul(PETAL_WHITE, near ? 0.16 : 0.5), to: PETAL_WHITE, eye: k || !near ? lin('#2A2A20') : null, eyeSize: near ? 0.0095 : 0.014, bend, near, start: k * Math.PI / 3 + r(), disc: near ? 0 : 5 });
  }
  if (near) for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; leaf(m, { at: add(top, up, 0.008), way: unit(add(up, [Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9])), long: 0.017, wide: 0.004, segs: 1, blunt: 1, from: lin('#1C1A22'), to: lin('#3A3244'), bend }); }
  if (near) tuftLeaves(m, near, r, x, z, 2, 0.2, 0.024, lin('#86A06A'));
});

const buttercup = () => posy(9, 14, 0.46, (m, near, r, x, z) => {
  const h = r.in(0.2, 0.5);
  const { top, way } = stem(m, x, z, h, [r.in(-0.09, 0.09), r.in(-0.09, 0.09)], { near, r: 0.0026 });
  const size = r.in(0.8, 1.2);
  head(m, { at: top, way: unit(add(way, [r.in(-0.6, 0.6), 0.5, r.in(-0.6, 0.6)])), petals: near ? 5 : 3, long: (near ? 0.02 : 0.026) * size, wide: (near ? 0.0225 : 0.042) * size, open: r.in(0.5, 0.75), droop: -0.25, from: mul(PETAL_WHITE, 0.72), to: PETAL_WHITE, eye: near ? lin('#E9A21A') : null, eyeSize: 0.006 * size, bend: h * h * 1.4, near, start: r(), disc: near ? 0 : 4 });
});

const crocus = () => posy(13, 6, 0.24, (m, near, r, x, z) => {
  const h = r.in(0.09, 0.17);
  const { top } = stem(m, x, z, h, [r.in(-0.03, 0.03), r.in(-0.03, 0.03)], { near, segs: 1, r: 0.01, colour: lin('#D8E8C8') });
  head(m, { at: top, way: unit([r.in(-0.25, 0.25), 1, r.in(-0.25, 0.25)]), petals: near ? 6 : 4, long: 0.115, wide: 0.055, open: 0.3, from: mul(PETAL_WHITE, 0.7), to: PETAL_WHITE, eye: near ? lin('#FF9A2E') : null, eyeSize: 0.012, bend: 0.04, near });
  if (near) tuftLeaves(m, near, r, x, z, 3, 0.15, 0.012);
});

/** A bell hanging from `at`: a flared skirt of `n` sides. */
function bell(m: Mesh, at: V3, way: V3, size: number, n: number, from: V3, to: V3, bend: number, glow = 0) {
  const a = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : UP)), b = cross(way, a);
  const rows = [[0, 0.16], [0.45, 0.42], [0.8, 0.44], [1, 0.66]];
  let last: number[] | null = null;
  for (const [t, r] of rows) {
    const ring: number[] = [];
    for (let k = 0; k < n; k++) {
      const u = (k / n) * TAU, out = add(mul(a, Math.cos(u)), b, Math.sin(u));
      ring.push(m.v(add(add(at, way, size * t), out, size * r), unit(add(out, way, -0.2)), mix3(from, to, t), 1, [bend, 0.85, glow, 0]));
    }
    if (last) for (let k = 0; k < n; k++) { const q = (k + 1) % n; m.t(last[k], last[q], ring[k]); m.t(last[q], ring[q], ring[k]); }
    last = ring;
  }
}

/** Harebells: small cups on wires of stems, a few to each, nodding over the grass. */
const bluebell = () => posy(17, 9, 0.44, (m, near, r, x, z) => {
  const h = r.in(0.3, 0.6), a = r() * TAU, lean = [Math.cos(a) * r.in(0.06, 0.16), Math.sin(a) * r.in(0.06, 0.16)];
  stem(m, x, z, h, lean, { near, r: 0.0026, curl: 0.06, colour: lin('#6E9A5C') });
  const n = near ? 2 + Math.floor(r() * 2.99) : 1;
  for (let k = 0; k < n; k++) {
    const t = 1 - k * 0.15, u = a + k * 2.4, at = [x + lean[0] * t * t, h * (t - 0.06 * t ** 3), z + lean[1] * t * t], bend = t * t * h * h * 1.4;
    const way = unit([Math.cos(u) * 0.85, k ? 0.1 : 0.45, Math.sin(u) * 0.85]);
    if (near) bell(m, k ? add(at, way, 0.012) : at, way, 0.034 - 0.006 * k, 5, mul(PETAL_WHITE, 0.55), PETAL_WHITE, bend);
    else head(m, { at, way, petals: 3, long: 0.04, wide: 0.04, open: 0.5, from: mul(PETAL_WHITE, 0.6), to: PETAL_WHITE, eye: null, eyeSize: 0, bend, near });
  }
  if (near && r() < 0.5) tuftLeaves(m, near, r, x, z, 2, 0.16, 0.01, lin('#6FA05A'));
});

/** Seed heads over tall grass: a soft brush of fine hairs on a bowed stalk, which the sun shines through. */
const plume = () => posy(41, 6, 0.4, (m, near, r, x, z) => {
  const h = r.in(0.72, 1.02), a = r.in(-0.7, 0.7), lean = [Math.cos(a) * r.in(0.1, 0.26), Math.sin(a) * r.in(0.1, 0.26)];
  const { top, way } = stem(m, x, z, h, lean, { near, r: 0.0024, segs: near ? 4 : 2, curl: 0.05, colour: lin('#A9A763') });
  const long = r.in(0.115, 0.185), foot = lin('#857B4C'), tip = lin('#D8C99C'), sways = (p: V3) => (p[1] / top[1]) ** 2 * h * 1.4; // on from its stalk: what went further would be pulled out into a comb
  const s = unit(cross(way, [0, 0, 1])), q = cross(way, s), round = (u: number) => add(mul(s, Math.cos(u)), q, Math.sin(u));
  // Two crossed blades are the brush from afar; near the eye they are its core, and fine hairs stand out of it round and round, the longest in its lower half.
  const at = add(top, way, near ? -long * 0.04 : 0);
  for (let k = 0; k < 2; k++) leaf(m, { at, way, side: round(k * TAU / 4), long: long * (near ? 0.98 : 1.12), wide: near ? 0.02 : 0.034, segs: 1, belly: 0.4, droop: 0.2, from: foot, to: tip, tint: 1, sap: 0.7, bend: sways(at), bendTo: sways(add(add(at, way, long), [0, -1, 0], long * 0.2)) });
  if (near) for (let k = 0; k < 64; k++) {
    const t = k / 64, out = round(k * 2.4), full = Math.sin(Math.PI * (0.16 + 0.8 * t)) ** 0.7;
    const root = add(add(top, way, long * (t * 0.86 - 0.06)), [0, -1, 0], long * 0.2 * t * t), up = unit(add(add(way, out, r.in(0.24, 0.44) * (1 - 0.8 * t)), [0, -1, 0], 0.2 * t));
    const hair = long * r.in(0.24, 0.32) * (0.5 + 0.7 * full);
    leaf(m, { at: root, way: up, side: cross(way, out), long: hair, wide: 0.0042, segs: 1, belly: 0.3, from: mix3(foot, tip, 0.2 + 0.4 * t), to: mix3(tip, foot, r.in(0, 0.25)), tint: 1, sap: 0.8, bend: sways(root), bendTo: sways(add(root, up, hair)) });
  }
});

/** Red campion: five notched petals, flat open, several stems to a plant. */
const campion = () => posy(43, 10, 0.4, (m, near, r, x, z) => {
  const h = r.in(0.28, 0.56);
  const { top, way } = stem(m, x, z, h, [r.in(-0.1, 0.1), r.in(-0.1, 0.1)], { near, r: 0.003, colour: lin('#7E9460') });
  const size = r.in(0.85, 1.2);
  head(m, { at: top, way: unit(add(way, [r.in(-0.7, 0.7), 0.55, r.in(-0.7, 0.7)])), petals: near ? 5 : 3, long: (near ? 0.024 : 0.028) * size, wide: (near ? 0.018 : 0.038) * size, open: r.in(0.62, 0.86), droop: 0.3, from: mul(PETAL_WHITE, 0.6), to: PETAL_WHITE, eye: near ? lin('#FFF0D8') : null, eyeSize: 0.005, bend: h * h * 1.4, near, disc: near ? 0 : 5 });
  if (near && r() < 0.4) tuftLeaves(m, near, r, x, z, 2, 0.13, 0.026, lin('#7C9E62'));
});

const moonbell = () => posy(19, 3, 0.2, (m, near, r, x, z) => {
  const h = r.in(0.5, 0.8), a = r() * TAU, lean = [Math.cos(a) * 0.24, Math.sin(a) * 0.24];
  const { top } = stem(m, x, z, h, lean, { near, curl: 0.2, colour: lin('#5E8C86'), segs: near ? 5 : 2, r: 0.011 });
  bell(m, top, unit([Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35]), near ? 0.115 : 0.13, near ? 7 : 4, mul(PETAL_WHITE, 0.62), PETAL_WHITE, h * h * 1.2, 1);
  for (let k = 0; k < (near ? 3 : 1); k++) {
    const t = 0.5 + k * 0.16;
    bell(m, [x + lean[0] * t * t, h * (t - 0.2 * t ** 3), z + lean[1] * t * t], unit([Math.sin(a + k * 2), -1.1, Math.cos(a + k * 2)]), 0.068, near ? 6 : 3, mul(PETAL_WHITE, 0.62), PETAL_WHITE, t * t * h * h, 0.8);
  }
  tuftLeaves(m, near, r, x, z, 4, 0.34, 0.06, lin('#4F8078'));
});

const lupin = () => posy(23, 3, 0.26, (m, near, r, x, z) => {
  const h = r.in(0.72, 1.12), lean = [r.in(-0.08, 0.08), r.in(-0.08, 0.08)];
  stem(m, x, z, h, lean, { near, r: 0.006, colour: lin('#7DA35A') });
  const rows = near ? 15 : 5, round = near ? 6 : 4;
  for (let k = 0; k < rows; k++) {
    const t = k / (rows - 1), y = mix(0.4, 1, t) * h, ty = y / h;
    const size = mix(0.056, 0.016, t ** 1.3) * (near ? 1 : 1.7);
    for (let j = 0; j < round; j++) {
      const a = (j / round) * TAU + k * 0.55, out = [Math.cos(a), 0, Math.sin(a)];
      const at = [x + lean[0] * ty * ty, y, z + lean[1] * ty * ty];
      leaf(m, {
        at: add(at, out, 0.01), way: unit(add(out, UP, mix(0.25, 1.4, t))), long: size * 1.25, wide: size * 0.78, segs: 1, blunt: 0.75,
        // Each spire is dark in its heart and at its opened foot pale, and its buds are tipped with white.
        from: mul(PETAL_WHITE, 0.45), to: mul(PETAL_WHITE, mix(0.82, 1.1, t)), tint: mix(1, 0.72, t), sap: 0.7, bend: ty * ty * h * 0.55, round: [at[0], y - 0.03, at[2]],
      });
    }
  }
  const leaves = near ? 5 : 2;
  for (let k = 0; k < leaves; k++) {
    const a = (k / leaves) * TAU + r(), y = r.in(0.08, 0.3), hub = [x + Math.cos(a) * 0.15, y + 0.06, z + Math.sin(a) * 0.15];
    for (let j = 0; j < (near ? 7 : 3); j++) {
      const b = (j / (near ? 7 : 3)) * TAU;
      leaf(m, { at: hub, way: unit([Math.cos(b), 0.35, Math.sin(b)]), long: 0.12, wide: near ? 0.034 : 0.07, segs: 1, belly: 0.6, blunt: 0.3, from: mul(DEEP, 0.9), to: GREEN, bend: 0.06, sap: 0.8 });
    }
  }
});

/** How wide a fern's frond stands along its length: longest leaflets a third of the way. */
const frondWide = (t: number) => Math.max(0.1, Math.min(1, 1.15 * Math.sin(Math.PI * Math.min(1, t * 0.84 + 0.17)) ** 0.7 * (1 - 0.22 * t)));
const fern = () => both((m, near) => {
  const r = dice(29), n = near ? 13 : 7;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + r.in(-0.25, 0.25), long = r.in(0.72, 1.05), rise = r.in(0.8, 2.3), out = [Math.cos(a), 0, Math.sin(a)];
    leaf(m, { at: mul(out, 0.02), way: [out[0], rise, out[2]], side: [-out[2], 0, out[0]], long, wide: long * (near ? 0.42 : 0.5), segs: near ? 6 : 2, droop: 0.36 + 0.22 * rise, fold: near ? 0.3 : 0, shape: frondWide,
      from: mul(DEEP, 0.85), to: PALE, tint: 1, sap: 0.95, moss: 0.7, bend: 0.02, bendTo: 0.42, cut: 'frond', own: r() });
  }
});

/** A monstera: great cut leaves, each on a stalk of its own, hanging from where the stalk meets them. */
const heartWide = (t: number) => (t < 0.24 ? 0.55 + 0.45 * Math.sin((t / 0.24) * Math.PI / 2) : Math.cos(((t - 0.24) / 0.76) * Math.PI / 2) ** 0.7);
const broadleaf = () => both((m, near) => {
  const r = dice(31), n = near ? 9 : 5;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + r.in(-0.3, 0.3), high = r.in(0.35, 1), long = r.in(0.5, 0.72) * (near ? 1 : 1.15), out = [Math.cos(a), 0, Math.sin(a)], reach = 0.24 + 0.3 * (1 - high) + 0.12 * r();
    const knee = [out[0] * reach * 0.45, high * 0.7, out[2] * reach * 0.45], hub = [out[0] * reach, high, out[2] * reach];
    tube(m, [[0, 0, 0], knee, hub], (t: number) => 0.016 - 0.006 * t, () => lin('#5F8C45'), { sides: near ? 4 : 3, fx: (t: number) => [t * 0.2 * high, 0.4, 0, 0] });
    leaf(m, { at: add(hub, out, -0.08 * long), way: unit([out[0], r.in(-0.1, 0.35), out[2]]), side: [-out[2], r.in(-0.25, 0.25), out[0]], long, wide: long * 0.95, segs: near ? 6 : 3, droop: 0.32, fold: 0.2, shape: heartWide,
      from: mul(DEEP, 0.95), to: lin('#86BC58'), tint: 1, sap: 0.9, bend: 0.2 * high, bendTo: 0.2 * high + 0.16, cut: 'monstera', own: r() });
  }
});

/** A banana: a green stem taller than a man, and leaves as long as one, torn by the wind. */
const bananaWide = (t: number) => (t < 0.1 ? 0.25 + 7 * t : t > 0.82 ? Math.max(0.12, Math.sqrt(Math.max(0, 1 - ((t - 0.82) / 0.18) ** 2))) : 1);
const banana = () => both((m, near) => {
  const r = dice(37);
  for (const [x, z, tall, n] of [[0, 0, 1.5, 8], [0.42, 0.3, 0.8, 5]]) {
    tube(m, [[x, -0.1, z], [x, tall * 0.5, z], [x + 0.03, tall, z]], (t: number) => 0.105 - 0.05 * t, (t: number, j) => mul(mix3(lin('#7C6A40'), lin('#86A84E'), smooth(0.1, 0.6, t)), 0.85 + 0.12 * (j % 3)), { sides: near ? 8 : 4, fx: (t: number) => [t * t * 0.12, 0.25, 0, 0.3 * (1 - t)] });
    for (let k = 0; k < (near ? n : Math.ceil(n * 0.7)); k++) {
      const t = k / n, a = k * 2.4 + x * 9 + r.in(-0.2, 0.2), out = [Math.cos(a), 0, Math.sin(a)], rise = mix(0.35, 2.6, t) + r.in(-0.1, 0.1), long = (tall * 0.55 + 0.85) * r.in(0.85, 1.1);
      leaf(m, { at: [x + 0.03 + out[0] * 0.05, tall * (0.86 + 0.14 * t), z + out[2] * 0.05], way: [out[0], rise, out[2]], side: [-out[2], 0, out[0]], long, wide: long * 0.3, segs: near ? 8 : 3, droop: 0.42 + 0.32 * r(), fold: 0.34, shape: bananaWide,
        from: lin('#6E9C3E'), to: lin('#9CCB57'), tint: 1, sap: 1, bend: 0.1, bendTo: 0.55, cut: 'banana', own: r() });
    }
  }
});

/** A tree fern: a shaggy trunk and a crown of arching fronds, with the dead ones hanging under it. */
const treefern = () => both((m, near) => {
  const r = dice(41), tall = 2.3, n = near ? 20 : 11;
  const sides = near ? 9 : 5, shag = Array.from({ length: sides }, () => r.in(0.86, 1.14));
  tube(m, [[0, -0.15, 0], [0.04, 0.5, 0.02], [0.1, 1.3, 0.05], [0.12, tall, 0.06]], (t: number) => 0.15 - 0.05 * smooth(0, 0.6, t), (t: number, j: number) => mul(mix3(lin('#4A3524'), lin('#7A5C3E'), (shag[j] - 0.86) / 0.28), 0.75 + 0.35 * t), { sides, bark: { layer: LAYER.barkPalm, round: 1, tile: 0.8 }, bumps: (j: number, t: number) => shag[j] * (1 + 0.12 * Math.sin(t * 31 + j * 2.1)), fx: (t: number) => [0, 0, 0, 0.5 * (1 - t)] });
  for (let k = 0; k < n; k++) {
    const old = k >= n - (near ? 3 : 1), a = k * 2.4 + r.in(-0.2, 0.2), out = [Math.cos(a), 0, Math.sin(a)], rise = old ? -0.6 : mix(0.6, 3, k / n), long = old ? 0.95 : r.in(1.5, 1.95);
    leaf(m, { at: [0.12 + out[0] * 0.05, tall - 0.04, 0.06 + out[2] * 0.05], way: [out[0], rise, out[2]], side: [-out[2], 0, out[0]], long, wide: long * 0.42, segs: near ? 7 : 3, droop: old ? 0.3 : 0.6 + 0.12 * rise, fold: near ? 0.26 : 0, shape: frondWide,
      from: old ? lin('#6B4A2A') : mul(DEEP, 0.95), to: old ? lin('#9A7142') : PALE, tint: old ? 0 : 1, sap: old ? 0.4 : 1, bend: 0.03, bendTo: 0.5, cut: 'frond', own: r() });
  }
});

/** A leafy mound: a dark heart, and leafy twigs standing out of a handful of round lumps, each lit as part of the mound. */
/** While it is a list, near leafy mounds tell their twigs to it and leave them out of their model. */
let apart: number[] | null = null;
function shrubbery(m: Mesh, near: boolean, seed: number, lumps: readonly { at: V3; r: number }[], twigs: number, { size = 0.34, dark = lin('#2F6A2C'), light = lin('#8FBE45'), lift = 0, layers = [LAYER.broad2] } = {}) {
  const r = dice(seed);
  const whole = lumps.reduce<V3>((a, l) => add(a, l.at, 1 / lumps.length), [0, 0, 0]);
  const top = Math.max(...lumps.map((l) => l.at[1] + l.r));
  // Afar the heart shows between fewer twigs, so it takes some of their light, or the bush is a black dot on the sand.
  const heart = near ? mul(dark, 0.62) : mix3(dark, light, 0.1), over = near ? dark : mix3(dark, light, 0.45), lit = near ? 0 : 0.14;
  for (const l of lumps) {
    blob(m, near ? 1 : 0, (d: V3) => add(l.at, d, l.r * (near ? 0.5 : 0.62)), (v: V3) => mix3(heart, over, smooth(0, top, v[1])), { tint: 1, fx: (v: V3) => [Math.max(0, v[1] - lift) * 0.12, 0.35, 0, 0], keepNormals: true });
  }
  const area = lumps.reduce((a, l) => a + l.r * l.r, 0);
  for (const l of lumps) {
    const n = Math.round(((near ? twigs : twigs * 0.3) * l.r * l.r) / area);
    for (let k = 0; k < n; k++) {
      // Even over the lump: a golden spiral, jogged.
      const y = 1 - (1.7 * (k + 0.5)) / n, t = k * 2.39996 + r.in(-0.3, 0.3), s = Math.sqrt(Math.max(0, 1 - y * y));
      const d = [s * Math.cos(t), y, s * Math.sin(t)], long = size * r.in(0.8, 1.25) * (near ? 1 : 1.7);
      const foot = add(l.at, d, Math.max(0, l.r * r.in(0.95, 1.2) - long * 0.8));
      const way = unit(add(add(d, UP, 0.35), r.way(), 0.45));
      if (foot[1] + way[1] * long < 0.06 || lumps.some((o) => o !== l && len(sub(add(foot, way, long * 0.6), o.at)) < o.r * 0.7)) continue;
      const right = unit(cross(way, add(UP, r.way(), 0.9))), face = cross(right, way);
      const shade = clamp01(0.55 * smooth(0, top, foot[1]) + 0.3 * Math.max(0, d[1]) + r.in(-0.05, 0.2) + lit), layer = r.pick(layers), first = m.count;
      if (near && apart) {
        const p = add(foot, way, long * 0.6);
        twigWords(apart, { at: foot, stem: way, face, size: long * 1.15, bow: 0.2, col: mix3(dark, light, clamp01(shade + 0.08)), ao: clamp01(0.35 + 0.65 * smooth(0, top, p[1]) * (0.6 + 0.4 * d[1])), crown: unit(add(add(unit(sub(p, mix3(l.at, whole, 0.4))), UP, 0.25), face, 0.2)), hue: r.in(-0.6, 0.6), layer, sway: [Math.max(0, p[1] - lift) * 0.4, 0.2, 0, r()], through: 0.9 });
        continue;
      }
      for (const [v, half] of CARD) for (const u of [-1, 1]) {
        const p = add(add(add(foot, way, long * v), right, u * half * long), sub([0, -0.7, 0], mul(face, 0.3)), long * (0.2 * v * v + 0.12 * half));
        m.v(p, unit(add(add(unit(sub(p, mix3(l.at, whole, 0.4))), UP, 0.25), face, 0.2)), mix3(dark, light, clamp01(shade + 0.25 * v - 0.1)), 1,
          [Math.max(0, p[1] - lift) * 0.14, 0.8, 0, 0.8 * smooth(0, 0.6, d[1])], [0.5 + u * half, v, layer]);
      }
      for (const o of [first, first + 2]) { m.t(o, o + 1, o + 3); m.t(o, o + 3, o + 2); }
    }
  }
}
const BUSH = [{ at: [0, 0.4, 0], r: 0.42 }, { at: [0.38, 0.28, 0.12], r: 0.31 }, { at: [-0.34, 0.3, 0.16], r: 0.33 }, { at: [0.05, 0.27, -0.4], r: 0.3 }, { at: [-0.12, 0.24, 0.42], r: 0.26 }];
const bush = () => both((m, near) => shrubbery(m, near, 37, BUSH, 230, { size: 0.36 }));
const rosebush = () => both((m, near) => {
  const dark = lin('#2E5A3A'), light = lin('#8FBF63');
  const before = m.count;
  shrubbery(m, near, 41, BUSH.map((l) => ({ at: mul(l.at, 0.92), r: l.r * 0.92 })), 200, { size: 0.33, dark, light });
  // The bush keeps its own green: only the roses are tinted.
  for (let v = before; v < m.count; v++) m.c[v * 4 + 3] = 0;
  const r = dice(43);
  for (let k = 0; k < (near ? 24 : 15); k++) {
    const l = BUSH[k % BUSH.length], y = r.in(-0.1, 1), t = r() * TAU, s = Math.sqrt(1 - y * y), d = [s * Math.cos(t), y, s * Math.sin(t)];
    const at = add(mul(l.at, 0.92), d, l.r * 0.98);
    if (at[1] < 0.08) continue;
    head(m, { at, way: unit(add(d, UP, 0.3)), petals: near ? 5 : 3, long: 0.058, wide: near ? 0.062 : 0.1, open: 0.75, from: mul(PETAL_WHITE, 0.62), to: PETAL_WHITE, eye: near ? lin('#FFD66B') : null, eyeSize: 0.014, bend: at[1] * 0.14, near, segs: 1 });
  }
});

/** A young tree: one whip that leans to the light with a shorter one beside it, and thin shoots up both, each with a few leaves at its end. A ball on a stick was a toy's. */
const sapling = () => both((m, near) => {
  const bark = lin('#8A6A4E'), stem = (h: number): V3 => [0.07 * Math.sin(h * 1.7), h, 0.05 * Math.sin(h * 2.3 + 1)], small = (h: number): V3 => [0.05 + h * 0.2, h, -0.04 - h * 0.13];
  const lumps: { at: V3; r: number }[] = [];
  for (const [line, tall, thick, shoots, own] of [[stem, 2.15, 0.03, 9, 0], [small, 1.35, 0.02, 5, 1.1]] as const) {
    tube(m, [line(-0.05), line(tall * 0.35), line(tall * 0.7), line(tall)], (t: number) => thick * (1 - t * 0.75), (t: number) => mix3(mul(bark, 0.7), bark, t), { sides: near ? 5 : 3, fx: (t: number) => [t * t * 0.22, 0, 0, 0] });
    for (let k = 0; k < shoots; k++) {
      const t = (k + 0.5) / shoots, h = tall * (0.3 + 0.7 * t), a = k * 2.39996 + own * 3, out = tall * 0.23 * (1 - t) ** 0.7 + 0.03, at = add(line(h), [Math.cos(a) * out, 0.05, Math.sin(a) * out]);
      lumps.push({ at, r: tall * 0.084 * (1.25 - 0.55 * t) });
      if (near) tube(m, [line(h - out * 0.8), at], (u: number) => 0.011 * (1 - u * 0.5), () => bark, { sides: 3, fx: (u: number) => [0.05 + t * 0.12 + u * 0.05, 0, 0, 0] });
    }
  }
  // From afar every other shoot stands for two.
  shrubbery(m, near, 47, near ? lumps : lumps.filter((_, i) => i % 2 === 0).map((l) => ({ at: l.at, r: l.r * 1.35 })), 185, { size: 0.3, light: lin('#A6CB45'), dark: lin('#3F7E30'), lift: 0.3, layers: [LAYER.broad2, LAYER.birch] });
});

const clover = () => both((m, near) => {
  const r = dice(53);
  for (let k = 0; k < (near ? 26 : 12); k++) {
    const a = r() * TAU, d = 0.42 * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = r.in(0.05, 0.12), turn = r() * TAU;
    if (near && k % 7 === 0) {
      blob(m, 0, (q: V3) => add([x, y + 0.06, z], q, 0.022), (v, n: V3) => mix3(lin('#D7B4D6'), PETAL_WHITE, n[1] * 0.5 + 0.5), { fx: () => [0.03, 0.5, 0, 0] });
      continue;
    }
    for (let j = 0; j < 3; j++) {
      const t = turn + (j / 3) * TAU;
      leaf(m, { at: [x, y, z], way: [Math.cos(t), 0.12, Math.sin(t)], side: [-Math.sin(t), 0, Math.cos(t)], long: near ? 0.055 : 0.08, wide: near ? 0.056 : 0.08, segs: near ? 2 : 1, belly: 0.75, blunt: 0.6, from: mul(PALE, 0.85), to: mul(GREEN, 0.92), tint: 1, sap: 0.6, bend: 0.02 });
    }
  }
});

/** What a fallen leaf keeps of its kind's colour. */
const FALLEN = [0.62, 0.56, 0.5];
const litter = () => both((m, near) => {
  // A photographed scatter of leaves on a sheet that lies on the ground corner by corner, and a few that stand off it.
  const cuts = near ? 4 : 2, half = 0.5, fx = [0, 0.3, 0, 0];
  for (let z = 0; z <= cuts; z++) for (let x = 0; x <= cuts; x++) m.v([(x / cuts * 2 - 1) * half, 0.012, (z / cuts * 2 - 1) * half], UP, FALLEN, 1, fx, [x / cuts, z / cuts, LAYER.litter]);
  for (let z = 0; z < cuts; z++) for (let x = 0; x < cuts; x++) { const a = z * (cuts + 1) + x, b = a + cuts + 1; m.t(a, b, a + 1); m.t(a + 1, b, b + 1); }
  if (!near) return;
  const r = dice(59);
  for (let k = 0; k < 9; k++) {
    const a = r() * TAU, d = 0.46 * Math.sqrt(r()), t = r() * TAU, shade = r.in(0.6, 1.15), long = r.in(0.06, 0.1);
    leaf(m, { at: [Math.cos(a) * d, 0.03, Math.sin(a) * d], way: [Math.cos(t), r.in(0.1, 0.5), Math.sin(t)], side: unit([-Math.sin(t), r.in(-0.3, 0.3), Math.cos(t)]), long, wide: long * 0.6, segs: 2, belly: 0.45, droop: 0.3, fold: 0.35, from: mul(PETAL_WHITE, shade * 0.75), to: mul(PETAL_WHITE, shade), tint: 1, sap: 0.3 });
  }
});

/** A cap on a stalk: `rows` its profile as (radius, height) from rim to crown, in cap sizes. */
function mushroom(m: Mesh, near: boolean, r: Dice, x: number, z: number, high: number, cap: number, { colour, gill, stalk, spots = 0, tint = 1, dome = 0.7 }: {
  colour: V3; gill: V3; stalk: V3; spots?: number; tint?: number; dome?: number;
}) {
  const lean = [r.in(-0.12, 0.12) * high, r.in(-0.12, 0.12) * high], at = [x + lean[0], high, z + lean[1]];
  tube(m, [[x, -0.02, z], [x + lean[0] * 0.3, high * 0.5, z + lean[1] * 0.3], at], (t: number) => cap * mix(0.3, 0.17, t), (t: number) => mix3(mul(stalk, 0.72), stalk, t), { sides: near ? 7 : 4, fx: () => [0, 0.2, 0, 0] });
  const sides = near ? 12 : 6;
  const rows: [number, number, V3][] = near ? [[0.2, -0.1, gill], [0.95, -0.13, gill], [1, -0.02, colour], [0.86, dome * 0.45, colour], [0.5, dome * 0.86, colour], [0, dome, colour]] : [[0.2, -0.1, gill], [1, -0.06, colour], [0.7, dome * 0.66, colour], [0, dome, colour]];
  let last: number[] | null = null;
  for (const [k, [rad, y, col]] of rows.entries()) {
    const ring: number[] = [], under = k < (near ? 2 : 1);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU, d = [Math.cos(a), 0, Math.sin(a)];
      ring.push(m.v(add([at[0], at[1] + y * cap, at[2]], d, rad * cap), under ? [0, -1, 0] : unit([d[0] * rad, 0.35 + y / dome, d[2] * rad]), mul(col, under ? 0.8 : mix(0.82, 1.08, y / dome)), under ? 0 : tint, [0, under ? 0.1 : 0.3, 0, 0]));
    }
    if (last) for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; m.t(last[j], ring[j], last[q]); m.t(last[q], ring[j], ring[q]); }
    last = ring;
  }
  if (!near) return;
  for (let s = 0; s < spots; s++) {
    const a = s * 2.4 + 0.3, q = Math.sqrt((s + 0.4) / spots) * 0.86, y = dome * Math.cos((q * Math.PI) / 2) ** 0.85;
    const n = unit([Math.cos(a) * q, 0.35 + y / dome, Math.sin(a) * q]), c = [at[0] + Math.cos(a) * q * cap, at[1] + y * cap + 0.004, at[2] + Math.sin(a) * q * cap];
    const u = unit(cross(n, [0.3, 0.1, 1])), w = cross(n, u), size = cap * r.in(0.08, 0.15);
    const mid = m.v(add(c, n, size * 0.45), n, lin('#FFF8EA'), 0, [0, 0.2, 0, 0]), ring = [];
    for (let j = 0; j < 6; j++) { const t = (j / 6) * TAU; ring.push(m.v(add(add(c, u, Math.cos(t) * size), w, Math.sin(t) * size), unit(add(n, add(mul(u, Math.cos(t)), w, Math.sin(t)), 0.6)), lin('#F2E6D0'), 0, [0, 0.2, 0, 0])); }
    for (let j = 0; j < 6; j++) m.t(ring[j], ring[(j + 1) % 6], mid);
  }
}
const CREAM = lin('#F4EAD6');
const toadstool = () => both((m, near) => {
  const r = dice(61);
  for (const [x, z, h, c, s] of [[0, 0, 0.27, 0.15, 13], [0.19, 0.08, 0.17, 0.095, 9], [-0.12, 0.16, 0.11, 0.065, 6], [0.06, -0.17, 0.08, 0.045, 0]]) mushroom(m, near, r, x, z, h, c, { colour: PETAL_WHITE, gill: CREAM, stalk: CREAM, spots: s });
});
const browncap = () => both((m, near) => {
  const r = dice(67);
  for (let k = 0; k < (near ? 6 : 4); k++) { const a = k * 2.4, d = 0.05 * Math.sqrt(k) * 1.7; mushroom(m, near, r, Math.cos(a) * d, Math.sin(a) * d, r.in(0.07, 0.17), r.in(0.035, 0.07), { colour: PETAL_WHITE, gill: lin('#D8C2A0'), stalk: lin('#EAD9BC'), dome: 0.85 }); }
});

/** Bark along a tube: furrows by side, lighter ridges. */
const BARK = lin('#7A5C44'), BARK_LIGHT = lin('#A58A6C');
const WOOD_END = { rim: lin('#8D6E50'), ring: lin('#D9B98A'), heart: lin('#B98F62') };
const log = () => both((m, near) => {
  const r = dice(71), sides = near ? 14 : 7;
  const ridge = Array.from({ length: sides }, () => r.in(0.9, 1.08));
  tube(m, [[-1.25, 0.24, 0.05], [-0.75, 0.25, 0], [-0.2, 0.26, -0.03], [0.35, 0.25, 0], [0.9, 0.24, 0.05], [1.3, 0.22, 0.09]], (t: number) => (0.28 - 0.05 * t) * (1 + 0.05 * Math.sin(t * 17)), (t: number, j: number) => mul(mix3(BARK, BARK_LIGHT, (ridge[j] - 0.9) / 0.18), 0.9 + 0.2 * Math.sin(t * 17 + j)), {
    sides, cap: WOOD_END, tint: 1, bark: { layer: LAYER.barkOak, round: 2, tile: 0.95 }, bumps: (j: number, t: number) => ridge[j] * (1 + 0.03 * Math.sin(t * 23 + j * 2)), fx: (t: number, d: V3) => [0, 0, 0, smooth(0.1, 0.75, d[1] + 0.22 * Math.sin(t * 13))],
  });
  tube(m, [[0.45, 0.4, 0.05], [0.55, 0.66, 0.2], [0.62, 0.8, 0.24]], (t: number) => 0.07 * (1 - t * 0.45), () => BARK, { sides: near ? 7 : 4, cap: WOOD_END, tint: 1, bark: { layer: LAYER.barkOak, round: 1, tile: 0.6 } });
  if (near) {
    // A few brackets and brown caps where it is damp.
    for (const [x, y, z] of [[-0.55, 0.3, 0.26], [-0.42, 0.22, 0.27], [-0.68, 0.2, 0.26]]) blob(m, 1, (d: V3) => [x + d[0] * 0.09, y + d[1] * 0.02, z + Math.max(-0.02, d[2]) * 0.09], (v, n: V3) => mix3(lin('#D9A86A'), CREAM, n[1] * 0.5 + 0.5));
    for (const [x, z] of [[0.05, -0.05], [0.13, 0.04], [0.0, 0.08]]) { const at = m.count; mushroom(m, true, r, x, z, r.in(0.06, 0.1), 0.035, { colour: lin('#C98F5C'), gill: CREAM, stalk: CREAM, tint: 0 }); for (let v = at; v < m.count; v++) m.p[v * 3 + 1] += 0.5; }
  }
});
const stump = () => both((m, near) => {
  const r = dice(73), sides = near ? 14 : 7, ridge = Array.from({ length: sides }, (_, j: number) => r.in(0.94, 1.06) + 0.1 * Math.max(0, Math.sin((j / sides) * TAU * 3)));
  tube(m, [[0, -0.12, 0], [0, 0.03, 0], [0, 0.16, 0], [0.01, 0.42, 0]], (t: number) => mix(0.5, 0.3, smooth(0, 0.7, t)), (t: number, j) => mul(mix3(BARK, BARK_LIGHT, ridge[j] - 0.94), 0.7 + 0.35 * t), {
    sides, cap: WOOD_END, tint: 1, bark: { layer: LAYER.barkOak, round: 3, tile: 0.85 }, bumps: (j, t: number) => mix(ridge[j] * 1.05, ridge[j], t), fx: (t: number, d: V3) => [0, 0, 0, 0.55 * smooth(-0.3, 0.8, Math.sin(d[0] * 4 + 1) * 0.6 + 0.35 - t)],
  });
});

/** Smooth noise from -1 to 1, a metre to a hill. */
function bumps([x, y, z]: V3, seed: number) {
  const i = [Math.floor(x), Math.floor(y), Math.floor(z)], f = [x - i[0], y - i[1], z - i[2]].map((t) => t * t * (3 - 2 * t));
  const at = (a: number, b: number, c: number) => { let h = Math.imul(i[0] + a, 374761393) + Math.imul(i[1] + b, 668265263) + Math.imul(i[2] + c, 2147483647) + seed * 1274126177; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  const side = (c: number) => mix(mix(at(0, 0, c), at(1, 0, c), f[0]), mix(at(0, 1, c), at(1, 1, c), f[0]), f[1]);
  return mix(side(0), side(1), f[2]);
}
/**
 * A chiselled stone: a ball cut by planes, its edges a little worn. Its faces take the light flat, its edges catch it
 * and its hollows and foot hold shade, all painted in; the land's own colour settles on what faces up.
 */
function stone(m: Mesh, detail: number, seed: number, { at = [0, 0, 0], size = [1, 0.8, 0.9], cuts = 15, sink = 0.28, depth = [0.56, 0.86], strata = 0, tint = 1 }: {
  at?: V3; size?: V3; cuts?: number; sink?: number; depth?: [number, number]; strata?: number; tint?: number;
} = {}) {
  const r = dice(seed), planes: { d: V3; o: number; tone: number }[] = [];
  for (let k = 0; k < cuts; k++) {
    const d = r.way();
    planes.push({ d, o: r.in(...depth), tone: r.in(-0.09, 0.09) });
  }
  planes.push({ d: unit([r.in(-0.3, 0.3), 1, r.in(-0.3, 0.3)]), o: r.in(0.5, 0.68), tone: 0.05 });
  const cutBy: number[] = [], faces: (V3 | null)[] = [];
  const { p, f } = sphere(detail);
  const shape = p.map((d: V3) => {
    let q = mul(d, 1 + 0.07 * Math.sin(d[0] * 5 + seed) * Math.cos(d[2] * 4 - seed)), by = 0, face: V3 | null = null;
    for (let pass = 0; pass < 2; pass++) for (const c of planes) { const over = dot(q, c.d) - c.o; if (over > 0) { q = add(q, c.d, -over * 0.95); by = c.tone; face = c.d; } }
    // It was broken by frost and lies on its broad side: pits and ridges finer than its faces, and a foot wider than its head.
    const h = clamp01(q[1] * 0.5 + 0.5), rough = bumps(mul(q, 2.3), seed) * 0.075 + bumps(mul(q, 5.1), seed + 7) * 0.035;
    q = add(q, d, rough);
    const spread = mix(1.24, 0.82, h);
    q = [q[0] * spread, q[1], q[2] * spread];
    if (strata) q[1] += strata * Math.sin(q[1] * 21) * 0.02;
    cutBy.push(by);
    // Lit as the face that cut it, so a facet reads flat and its edge is a worn, narrow turn.
    faces.push(face && unit([face[0] / size[0], face[1] / size[1], face[2] / size[2]]));
    // It stands as broad as it is: under its middle a ball draws in, and a stone that does so hangs over the ground.
    const broad = q[1] < 0 ? 1 / Math.sqrt(1 - Math.min(0.55, q[1] * q[1] * 1.25)) : 1;
    return [q[0] * broad * size[0], (q[1] + 1 - sink * 2) * size[1], q[2] * broad * size[2]];
  });
  // How far each corner stands out from its neighbours' mean: an edge or a crease.
  const first = m.count;
  const near = shape.map(() => [0, 0, 0, 0]);
  for (const [a, b, c] of f) for (const [u, v] of [[a, b], [b, c], [c, a]]) { for (const [s, t] of [[u, v], [v, u]]) { near[s][0] += shape[t][0]; near[s][1] += shape[t][1]; near[s][2] += shape[t][2]; near[s][3]++; } }
  const top = Math.max(...shape.map((q: V3) => q[1]));
  let k = 0;
  blob(m, detail, () => { const q = shape[k++]; return [q[0] + at[0], q[1] + at[1], q[2] + at[2]]; }, (v, n, i) => {
    const w = near[i], mean = [w[0] / w[3], w[1] / w[3], w[2] / w[3]];
    const edge = dot(sub(shape[i], mean), n) / (size[0] * (detail > 2 ? 0.03 : 0.07));
    const lit = 0.8 + cutBy[i] + clamp01(edge - 0.25) * 0.24 - clamp01(-edge) * 0.2 + 0.14 * n[1];
    const low = smooth(0, top * 0.42, v[1] - at[1]);
    // Shade is cool and light is warm.
    const g = lit * mix(0.62, 1, low);
    return [g * mix(0.92, 1.02, low), g, g * mix(1.1, 0.96, low)];
  }, { tint, fx: (v: V3, n: V3) => [0, STONE, 0, smooth(0.42, 0.86, n[1] + 0.16 * Math.sin(v[0] * 7 + v[2] * 5 + seed))] });
  faces.forEach((d, i) => { if (d) for (let k = 0, o = (first + i) * 3, u = unit(add([m.n[o], m.n[o + 1], m.n[o + 2]], d, 2.5)); k < 3; k++) m.n[o + k] = u[k]; });
}
const boulderA = () => both((m, near) => stone(m, near ? 3 : 2, 81, { size: [1.02, 0.8, 0.86], cuts: 17 }));
const boulderB = () => both((m, near) => stone(m, near ? 3 : 2, 97, { size: [0.84, 0.94, 0.76], cuts: 14, depth: [0.5, 0.84], sink: 0.27 }));
const slab = () => both((m, near) => {
  stone(m, near ? 3 : 1, 113, { size: [1.15, 0.3, 0.8], cuts: 12, sink: 0.1, depth: [0.62, 0.9], strata: 1 });
  stone(m, near ? 2 : 1, 127, { at: [-0.25, 0.32, 0.08], size: [0.66, 0.22, 0.5], cuts: 11, sink: 0.12, strata: 1 });
});
const pebbles = () => both((m, near) => {
  const r = dice(131);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + r.in(-0.4, 0.4), d = 0.17 * Math.sqrt(k) * r.in(0.8, 1.2), s = r.in(0.045, 0.13) * (k === 0 ? 1.3 : 1);
    stone(m, near ? 1 : 0, 140 + k, { at: [Math.cos(a) * d, -0.01, Math.sin(a) * d], size: [s * r.in(0.9, 1.3), s * 0.7, s], cuts: 9 });
  }
});

const CACTUS_DARK = lin('#3E7A4C'), CACTUS_LIGHT = lin('#8FC07A'), SPINE = lin('#F0E8C0');
/** A ribbed trunk through `path`: every second side stands out as a rib, pale along its spines; its end is a dome. */
/** A cactus's skin on a tube of so many ribs, each so wide (cutLeaf.ts). */
const skin = (wide: number, round: number) => ({ layer: -CUTS.cactus - Math.min(0.95, wide * 5), round, tile: 1 });
/** The spines off a crest, whose corners are `crest`: a ribbon of them standing out of it. */
function spines(m: Mesh, crest: readonly number[]) {
  let run = 0, last: number[] = [];
  const at = crest.map((v) => m.p.slice(v * 3, v * 3 + 3)), out = crest.map((v) => m.n.slice(v * 3, v * 3 + 3)), code = -CUTS.spines - 0.05 - 0.9 * ((crest[0] * 0.618) % 1);
  at.forEach((p, k) => {
    if (k) run += len(sub(p, at[k - 1]));
    const pair = [0, 1].map((e) => m.v(add(p, out[k], e * 0.036 - 0.002), out[k], mul(SPINE, 0.75), 0, [0.012, 0.5, 0, 0], [e, run, code]));
    if (k) { m.t(last[0], pair[0], last[1]); m.t(last[1], pair[0], pair[1]); }
    last = pair;
  });
}
function ribbed(m: Mesh, near: boolean, path: readonly V3[], r: number, ribs: number, { round = true } = {}) {
  const sides = near ? ribs * 2 : ribs, way = unit(sub(path[path.length - 1], path[path.length - 2])), end = path[path.length - 1];
  const full = [...path], radii = path.map((_, k: number) => (k === 0 ? r * 0.86 : r));
  if (round) for (const [y, k] of near ? [[0.45, 0.88], [0.8, 0.58], [0.96, 0.22]] : [[0.8, 0.55]]) { full.push(add(end, way, r * y)); radii.push(r * k); }
  const rows = tube(m, full, (t: number) => radii[Math.round(t * (full.length - 1))], (t: number, j: number) => {
    const crest = near ? j % 2 === 0 : true;
    return mul(crest ? mix3(CACTUS_LIGHT, SPINE, 0.22) : CACTUS_DARK, mix(0.72, 1.06, smooth(0, 0.4, t)));
  }, { sides, tint: 1, bark: skin((TAU * r) / ribs, ribs), bumps: near ? (j: number) => (j % 2 === 0 ? 1.07 : 0.8) : null, fx: () => [0.012, 0.12, 0, 0] });
  if (near) for (let j = 0; j < sides; j += 2) spines(m, rows.map(({ ring }) => ring[j]));
  const tip = m.v(add(end, way, r * (round ? 1 : 0.1)), way, CACTUS_LIGHT, 1, [0.012, 0.12, 0, 0]);
  for (let j = 0; j < sides; j++) m.t(rows[rows.length - 1].ring[j], rows[rows.length - 1].ring[j + 1], tip);
  return add(end, way, r);
}
const blossom = (m: Mesh, near: boolean, at: V3, way: V3, size: number, colour: V3) => head(m, { at, way, petals: near ? 7 : 4, long: size, wide: size * 0.7, open: 0.6, from: mul(colour, 0.8), to: mix3(colour, PETAL_WHITE, 0.25), eye: near ? lin('#FFD85A') : null, eyeSize: size * 0.25, tint: 0, bend: 0.012, near, segs: 1 });
const PINK = lin('#FF6FA8'), CORAL = lin('#FF7F5A');
const saguaro = () => both((m, near) => {
  const top = ribbed(m, near, [[0, -0.12, 0], [0, 0.4, 0], [0.01, 1.1, 0], [0, 1.8, 0.01], [0, 2.3, 0]], 0.25, 9);
  const arms = [[[0.16, 0.95, 0.05], [0.3, 0.955, 0.08], [0.43, 1, 0.1], [0.52, 1.09, 0.115], [0.555, 1.22, 0.12], [0.56, 1.7, 0.12]], [[-0.15, 1.25, -0.06], [-0.28, 1.255, -0.095], [-0.39, 1.3, -0.12], [-0.46, 1.38, -0.14], [-0.488, 1.5, -0.15], [-0.49, 1.86, -0.15]]].map((a) => ribbed(m, near, a, 0.13, 7));
  blossom(m, near, add(top, [0.09, -0.05, 0.03]), unit([0.5, 1, 0.2]), 0.09, PETAL_WHITE);
  blossom(m, near, add(top, [-0.07, -0.04, 0.06]), unit([-0.5, 1, 0.4]), 0.08, PETAL_WHITE);
  for (const a of arms) blossom(m, near, a, UP, 0.085, PETAL_WHITE);
});
const barrel = () => both((m, near) => {
  const ribs = near ? 14 : 8, sides = ribs * (near ? 2 : 1), rows = near ? 8 : 4;
  let last: number[] = [], run = 0;
  const all: number[][] = [], { layer } = skin(0.15, ribs);
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, a = mix(-0.75, Math.PI / 2 - 0.12, t), rad = 0.34 * Math.cos(a), y = 0.3 + 0.36 * Math.sin(a), ring: number[] = [];
    if (k) run += 0.35 * ((Math.PI / 2 + 0.63) / rows);
    for (let j = 0; j <= sides; j++) {
      const u = (j / sides) * TAU, crest = !near || j % 2 === 0, d = [Math.cos(u), 0, Math.sin(u)], b = near ? (crest ? 1.05 : 0.84) : 1;
      ring.push(m.v([d[0] * rad * b, y, d[2] * rad * b], unit([d[0] * Math.cos(a), Math.sin(a), d[2] * Math.cos(a)]), mul(crest ? mix3(CACTUS_LIGHT, SPINE, near ? 0.2 : 0.1) : CACTUS_DARK, mix(0.7, 1.08, t)), 1, [0, 0.12, 0, 0], [(j / sides) * ribs, run, layer]));
    }
    if (k > 0) for (let j = 0; j < sides; j++) { const q = j + 1; m.t(last[j], ring[j], last[q]); m.t(last[q], ring[j], ring[q]); }
    last = ring; all.push(ring);
  }
  if (near) for (let j = 0; j < sides; j += 2) spines(m, all.map((ring) => ring[j]));
  const c = m.v([0, 0.64, 0], UP, SPINE, 0, [0, 0.1, 0, 0]);
  for (let j = 0; j < sides; j++) m.t(last[j], c, last[j + 1]);
  for (let k = 0; k < (near ? 7 : 4); k++) { const a = (k / (near ? 7 : 4)) * TAU; blossom(m, near, [Math.cos(a) * 0.12, 0.62, Math.sin(a) * 0.12], unit([Math.cos(a), 1.4, Math.sin(a)]), 0.1, k % 2 ? CORAL : PINK); }
});
const pricklypear = () => both((m, near) => {
  const r = dice(151);
  const pad = (at: V3, way: V3, face: V3, size: number, depth: number) => {
    const w = unit(way), s = unit(cross(w, face)), n = cross(s, w), c = add(at, w, size * 0.5);
    const first = m.count;
    blob(m, near ? 1 : 0, (d: V3) => add(add(add(c, w, d[1] * size * 0.55), s, d[0] * size * 0.4 * (1 + d[1] * 0.18)), n, d[2] * size * 0.09), (v: V3, q: V3) => mix3(CACTUS_DARK, mix3(CACTUS_LIGHT, SPINE, 0.12), clamp01(0.3 + 0.9 * (Math.hypot(dot(sub(v, c), w) / 0.55, dot(sub(v, c), s) / 0.4) / size) ** 3 * 0.8 + 0.25 * q[1])), { tint: 1, fx: () => [0.02, 0.2, 0, 0] });
    for (let v = first; v < m.count; v++) { const q = sub(m.p.slice(v * 3, v * 3 + 3), c); m.l.splice(v * 3, 3, dot(q, s) / 0.05 + 40, dot(q, w), -CUTS.cactus - 0.25); }
    if (depth === 0) { if (r() < 0.75) blossom(m, near, add(c, w, size * 0.54), w, 0.075, r() < 0.5 ? CORAL : lin('#FFD34A')); return; }
    const kids = depth === 2 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const q = (k / Math.max(1, kids - 1) - 0.5) * 1.7 + r.in(-0.2, 0.2);
      pad(add(c, unit(add(mul(w, Math.cos(q)), s, Math.sin(q))), size * 0.47), unit(add(add(mul(w, Math.cos(q)), s, Math.sin(q)), UP, 0.5)), unit(add(n, s, r.in(-0.7, 0.7))), size * r.in(0.68, 0.84), depth - 1);
    }
  };
  pad([0, -0.05, 0], UP, [0.2, 0, 1], 0.44, 2);
  pad([0.22, -0.05, 0.12], [0.5, 1, 0.2], [0.8, 0, 0.6], 0.36, 1);
});
const dryshrub = () => both((m, near) => {
  const r = dice(163), wood = lin('#B79B78'), n = near ? 15 : 9;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + r.in(-0.3, 0.3), rise = r.in(0.6, 1.6), way = unit([Math.cos(a), rise, Math.sin(a)]), long = r.in(0.4, 0.68);
    const mid = add(mul(way, long * 0.5), r.way(), 0.05), end = add(mul(way, long), r.way(), 0.09);
    tube(m, [[0, 0, 0], mid, end], (t: number) => (near ? 0.013 : 0.02) * (1 - t * 0.75), (t: number) => mix3(mul(wood, 0.62), mul(wood, 1.15), t), { sides: 3, tint: 1, fx: (t: number) => [t * t * 0.18, 0.2, 0, 0] });
    for (let j = 0; j < (near ? 4 : 2); j++) {
      const from = mix3(mid, end, r()), out = add(from, unit(add(way, r.way(), 0.9)), r.in(0.12, 0.24));
      leaf(m, { at: from, way: sub(out, from), long: len(sub(out, from)), wide: near ? 0.02 : 0.05, segs: 1, belly: 0.3, blunt: 0.2, from: wood, to: mul(wood, 1.25), tint: 1, sap: 0.4, bend: 0.12 });
    }
  }
});

const BONE = lin('#F1E9D6'), BONE_DARK = lin('#B9AC90');
const bones = () => both((m, near) => {
  const sides = near ? 7 : 4, bone = (t: number) => mix3(BONE_DARK, BONE, 0.35 + 0.65 * Math.sin(Math.PI * clamp01(t * 0.8 + 0.2)));
  tube(m, [[-1.1, 0.06, 0], [-0.6, 0.3, 0.02], [0, 0.42, 0], [0.55, 0.34, 0], [1, 0.2, 0.02]], (t: number) => 0.055 * (1 - 0.3 * t), () => BONE, { sides, fx: (t, d: V3) => [0, 0, 0, smooth(0.6, 1, d[1]) * 0.3], bumps: near ? (j, t: number) => 1 + 0.25 * Math.sin(t * 60) : null });
  for (let k = 0; k < 6; k++) {
    const x = -0.62 + k * 0.24, y = 0.4 - Math.abs(k - 2.5) * 0.02, s = 1 - Math.abs(k - 2.2) * 0.13;
    for (const g of [-1, 1]) tube(m, [[x, y, 0], [x + 0.03, y + 0.16 * s, g * 0.24 * s], [x + 0.05, y + 0.02, g * 0.47 * s], [x + 0.03, y - 0.28, g * 0.5 * s], [x, -0.06, g * 0.36 * s]], (t: number) => 0.03 * (1.1 - t * 0.6), bone, { sides: near ? 5 : 3 });
  }
  // The skull, looking down its long nose, with its horns.
  blob(m, near ? 3 : 1, (d: V3) => {
    const nose = smooth(0, 1, d[0]);
    const eye = Math.exp(-((d[0] - 0.28) ** 2 + (Math.abs(d[2]) - 0.75) ** 2 + (d[1] - 0.45) ** 2) * 16);
    const k = 1 - 0.34 * eye;
    return [1.32 + (d[0] * 0.3 + nose * 0.22) * k, 0.2 + d[1] * 0.18 * (1 - 0.42 * nose) * k, d[2] * 0.19 * (1 - 0.45 * nose) * k];
  }, (v: V3) => { const e = Math.hypot(v[0] - 1.4, v[1] - 0.27, Math.abs(v[2]) - 0.13); return mix3(lin('#4A3F38'), mix3(BONE_DARK, BONE, smooth(0, 0.3, v[1])), smooth(0.035, 0.085, e)); });
  for (const g of [-1, 1]) tube(m, [[1.2, 0.32, g * 0.13], [1.14, 0.46, g * 0.32], [1.2, 0.62, g * 0.44], [1.32, 0.72, g * 0.42]], (t: number) => 0.045 * (1 - t * 0.92), (t: number) => mix3(BONE_DARK, BONE, t), { sides: near ? 6 : 3 });
});

const driftwood = () => both((m, near) => {
  const wood = lin('#C9BBA6'), grey = lin('#94897A'), sides = near ? 9 : 5;
  const look = { sides, tint: 1, bumps: (j: number, t: number) => 1 + 0.12 * Math.sin(j * 2.4 + t * 9), fx: (_t: number, d: V3) => [0, 0, 0, 0.35 * smooth(0.4, 1, -d[1])], cap: { rim: grey, ring: wood, heart: grey } };
  const paint = (t: number, j: number) => mix3(grey, wood, 0.5 + 0.5 * Math.sin(j * 2.1 + t * 3));
  tube(m, [[-1, 0.03, 0.1], [-0.5, 0.12, 0], [0, 0.11, -0.05], [0.55, 0.16, 0.08], [1, 0.32, 0.2]], (t: number) => 0.11 * (1 - t * 0.55), paint, look);
  tube(m, [[0.1, 0.12, -0.04], [0.35, 0.25, -0.26], [0.5, 0.42, -0.42]], (t: number) => 0.055 * (1 - t * 0.6), paint, look);
  tube(m, [[-0.55, 0.12, 0], [-0.75, 0.2, 0.22], [-0.8, 0.34, 0.36]], (t: number) => 0.045 * (1 - t * 0.6), paint, look);
});

const shells = () => both((m, near) => {
  const fan = (x: number, z: number, size: number, turn: number, a: V3, b: V3) => {
    const n = near ? 9 : 5, c = m.v([x, 0.02, z], UP, mul(a, 0.8), 1), ring = [];
    for (let k = 0; k <= n; k++) {
      const t = turn + (k / n - 0.5) * 2.3, d = [Math.cos(t), 0, Math.sin(t)], up = near && k % 2 ? 1 : 0;
      ring.push([m.v([x + d[0] * size * 0.6, size * (0.3 + up * 0.05), z + d[2] * size * 0.6], unit(add(UP, d, 0.3)), mul(a, up ? 1 : 0.84), 1), m.v([x + d[0] * size, size * 0.06, z + d[2] * size], unit(add(UP, d, 1)), mul(b, up ? 1.05 : 0.85), 1)]);
    }
    for (let k = 0; k < n; k++) { const [p, q] = [ring[k], ring[k + 1]]; m.t(c, q[0], p[0]); m.t(p[0], q[0], p[1]); m.t(q[0], q[1], p[1]); }
  };
  fan(0, 0, 0.085, 0.6, lin('#FFF1E4'), lin('#F2B8A2'));
  fan(0.26, 0.14, 0.055, 2.6, lin('#FFFFFF'), lin('#E9D3C2'));
  fan(-0.2, 0.2, 0.05, 4.4, lin('#F8DDE4'), lin('#E3A6B8'));
  // A starfish, arms humped along the middle.
  const o = [-0.16, 0, -0.18], star = lin('#F08A4B'), c = m.v([o[0], 0.035, o[2]], UP, mul(star, 1.15), 0), ring = [];
  for (let k = 0; k < 10; k++) {
    const t = (k / 10) * TAU + 0.4, r = k % 2 ? 0.035 : 0.115;
    ring.push(m.v([o[0] + Math.cos(t) * r, 0.008, o[2] + Math.sin(t) * r], unit([Math.cos(t), 1, Math.sin(t)]), mul(star, k % 2 ? 0.75 : 1), 0));
  }
  for (let k = 0; k < 10; k++) m.t(ring[k], c, ring[(k + 1) % 10]);
  if (near) tube(m, [[0.12, 0.028, -0.2], [0.16, 0.03, -0.17], [0.2, 0.026, -0.15], [0.25, 0.015, -0.12]], (t: number) => 0.032 * (1 - t * 0.94) * (1 + 0.12 * Math.sin(t * 30)), (t: number) => mix3(CREAM, lin('#D79A78'), t), { sides: 7 });
});

const reeds = () => both((m, near) => {
  const r = dice(173), green = lin('#A3B765'), dark = lin('#5F7F45');
  for (let k = 0; k < (near ? 16 : 8); k++) {
    const a = r() * TAU, d = 0.24 * Math.sqrt(r()), t = r() * TAU, lean = r.in(0.08, 0.34), long = r.in(0.9, 1.6);
    leaf(m, { at: [Math.cos(a) * d, -0.1, Math.sin(a) * d], way: unit([Math.cos(t) * lean, 1, Math.sin(t) * lean]), side: [-Math.sin(t), 0, Math.cos(t)], long, wide: near ? 0.034 : 0.06, segs: near ? 4 : 2, belly: 0.3, droop: lean * 0.7, from: mul(dark, 0.8), to: green, tint: 1, sap: 0.8, bend: 0, bendTo: 0.5 });
  }
  for (let k = 0; k < (near ? 4 : 3); k++) {
    const a = k * 2.2, x = Math.cos(a) * 0.13, z = Math.sin(a) * 0.13, h = r.in(1.25, 1.7), lean = [r.in(-0.12, 0.12), r.in(-0.12, 0.12)];
    stem(m, x, z, h, lean, { near, r: 0.009, colour: lin('#9DAE66') });
    const at = (t: number) => [x + lean[0] * t * t, h * t, z + lean[1] * t * t];
    tube(m, near ? [at(0.79), at(0.81), at(0.93), at(0.95)] : [at(0.79), at(0.95)], (t: number) => (near && (t < 0.1 || t > 0.9) ? 0.01 : 0.022), () => lin('#6E5542'), { sides: near ? 7 : 4, fx: () => [h * 0.55, 0.1, 0, 0] });
  }
});

const lilypads = () => both((m, near) => {
  const r = dice(181), sides = near ? 13 : 7;
  for (const [x, z, size] of [[0, 0, 0.42], [0.62, 0.28, 0.3], [-0.42, 0.55, 0.34], [0.2, -0.66, 0.27], [-0.62, -0.25, 0.22]]) {
    const turn = r() * TAU, c = m.v([x, 0.035, z], UP, lin('#A9CB6E'), 1, [0, 0.4, 0, 0]), ring = [];
    for (let k = 0; k <= sides; k++) {
      const t = turn + 0.22 + (k / sides) * (TAU - 0.44), w = 1 + 0.03 * Math.sin(k * 2.7);
      ring.push(m.v([x + Math.cos(t) * size * w, 0.05 + 0.008 * Math.sin(k * 1.9), z + Math.sin(t) * size * w], unit([-Math.cos(t) * 0.25, 1, -Math.sin(t) * 0.25]), lin(k % 2 ? '#6FA354' : '#7DB05C'), 1, [0, 0.4, 0, 0]));
    }
    for (let k = 0; k < sides; k++) m.t(ring[k], c, ring[k + 1]);
  }
  const at = [0.12, 0.05, 0.1];
  for (const [n, long, open, tone] of near ? [[8, 0.2, 0.8, 0.95], [7, 0.17, 0.5, 1], [5, 0.12, 0.25, 1.05]] : [[6, 0.2, 0.7, 1]]) head(m, { at, way: UP, petals: n, long, wide: 0.085, open, from: mul(PETAL_WHITE, tone), to: mul(lin('#FFB3D1'), tone), eye: null, eyeSize: 0.02, tint: 0, bend: 0, near, start: n });
  head(m, { at: add(at, UP, 0.03), way: UP, petals: 5, long: 0.05, wide: 0.03, open: 0.3, from: lin('#FFC93C'), to: lin('#FFE17A'), eye: null, eyeSize: 0.01, tint: 0, bend: 0, near: false });
});

const BUILDERS: Record<CoverName, () => CoverModel> = {
  daisy, poppy, bluebell, buttercup, lupin, crocus, moonbell, fern, broadleaf, bush, rosebush, sapling, clover, litter, toadstool, browncap, log, stump,
  boulderA, boulderB, slab, pebbles, saguaro, barrel, pricklypear, dryshrub, bones, driftwood, shells, reeds, lilypads, plume, campion, banana, treefern,
};
export type CoverModel = ReturnType<typeof both>;
/** The kind's model: { near, far }, each { position, normal, color, fx, index, triangles }. */
export const coverModel = (name: CoverName) => BUILDERS[name]();
/** The kinds that are leafy mounds. */
export const LEAFY_KINDS: readonly CoverName[] = ['bush', 'rosebush', 'sapling'];
/** One's near model with its leafy twigs told apart (sward/twigs.ts). */
export function leafyModel(name: CoverName) {
  apart = [];
  try { return { near: BUILDERS[name]().near, twigs: new Uint32Array(apart) }; } finally { apart = null; }
}

/** What the card takes of a model: so many numbers a corner (CoverProps.tsx names them), the last of them its kind's own. */
export const CORNER = 18;
export interface CoverPiece { points: Float32Array<ArrayBuffer>; index: Uint16Array<ArrayBuffer> }
function piece(kind: number, { position, normal, color, fx, leaf, index }: CoverModel['near']): CoverPiece {
  const n = position.length / 3, points = new Float32Array(n * CORNER);
  for (let i = 0; i < n; i++) {
    const o = i * CORNER;
    for (let c = 0; c < 3; c++) { points[o + c] = position[i * 3 + c]; points[o + 3 + c] = normal[i * 3 + c]; points[o + 14 + c] = leaf[i * 3 + c]; }
    for (let c = 0; c < 4; c++) { points[o + 6 + c] = color[i * 4 + c]; points[o + 10 + c] = fx[i * 4 + c]; }
    points[o + 17] = kind;
  }
  return { points, index };
}
/** Every kind's two pieces, in the order of `names`, and those of the leafy ones without the twigs that wear leaves. */
export interface CoverMade { kinds: { near: CoverPiece; far: CoverPiece }[]; leafy: { kind: number; name: CoverName; near: CoverPiece; twigs: Uint32Array<ArrayBuffer> }[] }
export const coverMade = (names: readonly CoverName[]): CoverMade => ({
  kinds: names.map((name, k) => { const { near, far } = coverModel(name); return { near: piece(k, near), far: piece(k, far) }; }),
  leafy: LEAFY_KINDS.map((name) => { const { near, twigs } = leafyModel(name), kind = names.indexOf(name); return { kind, name, near: piece(kind, near), twigs }; }),
});
