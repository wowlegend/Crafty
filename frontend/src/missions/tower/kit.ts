// kit.ts: what the tower's rooms and their furniture are shaped with (inside.ts, furniture.ts).
//
// A shape is plain arrays (p, n, u, c, i); a `put` lays shapes into one frame, whichever material, and in the end each
// material is one mesh. The parts that move have their own tools (shapes.ts), which work in three's geometries.
import * as THREE from 'three';
import type { V3 } from './shapes.ts';
import type { SurfaceName } from './surfaces.ts';
import { TAU, seeded } from '../../utils/maths.ts';

/** [x, y] or [x, y, z]; of a profile, [out, up]. */
export type Point = readonly number[];
/** Corners' places, normals and uv in metres, their colours if they have any, and the triangles between them. */
export interface Shape { p: ArrayLike<number>; n: ArrayLike<number>; u: number[]; c: number[] | null; i: ArrayLike<number> }
/** A shape being made: `v` adds a corner and gives its number, the others join corners by number. */
export interface Mesher extends Shape {
  p: number[]; n: number[]; i: number[];
  v: (p: Point, n: Point, u: number, v: number) => number;
  tri: (a: number, b: number, c: number) => void;
  quad: (a: number, b: number, c: number, d: number) => void;
  fan: (ids: readonly number[]) => void;
}
/** A place on a sweep's way: where a point (out, up) of the profile goes, where a direction does, and metres so far. */
export interface Station { p: (o: number, h: number) => Point; d: (o: number, h: number) => Point; s: number }
/** Where a shape goes in a frame: moved, turned, then sized. */
export type Place = readonly [x?: number, y?: number, z?: number, ry?: number, rx?: number, rz?: number, sx?: number, sy?: number, sz?: number];
/** What a shape is made of: a surface, or painted cloth and paper, iron, or light. */
/** `pane`: a window's glass, that has the sun behind it (roomLight.ts). */
export type Stuff = SurfaceName | 'paint' | 'iron' | 'glow' | 'pane' | 'heaven';
export type Tint = string | V3;
/** Lays shapes in one frame. `at` is the same hand in a frame of its own. */
export interface Put {
  (stuff: Stuff, shape: Shape, at?: Place, tint?: Tint): void;
  at: (...place: Place) => Put;
  rand: () => number;
}
export type Shade = (x: number, y: number, z: number) => number;
interface Bin { p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }
export interface Kit { hand: (frame: THREE.Matrix4, shade?: Shade | null) => Put; bins: Map<Stuff, Bin> }

export const T = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------------------------------------- shapes

/** An empty shape. A triangle turns itself to face the way its corners' normals point, so no winding is ever counted. */
export function mesher(): Mesher {
  const p: number[] = [], n: number[] = [], u: number[] = [], i: number[] = [];
  const tri = (a: number, b: number, c: number) => {
    const A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2];
    const vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-14) return;
    const along = x * (n[A] + n[B] + n[C]) + y * (n[A + 1] + n[B + 1] + n[C + 1]) + z * (n[A + 2] + n[B + 2] + n[C + 2]);
    if (along < 0) i.push(a, c, b); else i.push(a, b, c);
  };
  return {
    p, n, u, c: null, i, tri,
    v: (at, to, s, t) => { p.push(at[0], at[1], at[2]); n.push(to[0], to[1], to[2]); u.push(s, t); return p.length / 3 - 1; },
    quad: (a, b, c, d) => { tri(a, b, c); tri(a, c, d); },
    fan: (ids) => { for (let k = 2; k < ids.length; k++) tri(ids[0], ids[k - 1], ids[k]); },
  };
}
/** A shape from one of three's geometries, its uv times (su, sv). */
export function from(geo: THREE.BufferGeometry, su = 1, sv = 1): Shape {
  const at = geo.attributes, u = Array.from(at.uv.array, (x, k) => x * (k % 2 ? sv : su));
  return { p: at.position.array, n: at.normal.array, u, c: null, i: geo.index ? geo.index.array : Array.from({ length: at.position.count }, (_, k) => k) };
}
/** A box whose edges are rounded by `r`: 44 triangles. `grain` turns the picture so that it runs along the longer side. */
export function block(w: number, h: number, d: number, r = 0.02, grain = false): Mesher {
  const g = mesher(), H = [w / 2, h / 2, d / 2], q = Math.min(r, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
  const S = (c: number) => [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1];
  for (let c = 0; c < 8; c++) {
    for (let k = 0; k < 3; k++) {
      const s = S(c), p = s.map((x, j) => x * (j === k ? H[j] : H[j] - q)), a = k === 0 ? 2 : 0, b = k === 1 ? 2 : 1;
      const turn = grain && H[a] > H[b];
      g.v(p, s.map((x, j) => (j === k ? x : 0)), p[turn ? b : a], p[turn ? a : b]);
    }
  }
  // Its corners, its edges, its faces: a corner's three points are its three faces' own.
  for (let c = 0; c < 8 && r; c++) {
    g.tri(c * 3, c * 3 + 1, c * 3 + 2);
    for (let k = 0; k < 3; k++) if (!(c & (1 << k))) { const e = c | (1 << k), j = (k + 1) % 3, l = (k + 2) % 3; g.quad(c * 3 + j, e * 3 + j, e * 3 + l, c * 3 + l); }
  }
  for (let k = 0; k < 3; k++) for (const c of [0, 1 << k]) { const j = 1 << ((k + 1) % 3), l = 1 << ((k + 2) % 3); g.quad(c * 3 + k, (c | j) * 3 + k, (c | j | l) * 3 + k, (c | l) * 3 + k); }
  return g;
}
export const wood = (w: number, h: number, d: number, r = 0.015): Mesher => block(w, h, d, r, true);

/** A cushion: a box rounded by `r` the whole way over, 108 triangles. */
export function soft(w: number, h: number, d: number, r: number): Mesher {
  const g = mesher(), H = [w / 2, h / 2, d / 2], at = (x: number, k: number) => [-H[k], r - H[k], H[k] - r, H[k]][x];
  for (let k = 0; k < 3; k++) {
    const a = (k + 1) % 3, b = (k + 2) % 3;
    for (const s of [-1, 1]) {
      const id: number[] = [];
      for (let i = 0; i < 16; i++) {
        const p = [0, 0, 0]; p[k] = s * H[k]; p[a] = at(i % 4, a); p[b] = at(i >> 2, b);
        const q = p.map((x, j) => Math.max(r - H[j], Math.min(H[j] - r, x))), n = p.map((x, j) => x - q[j]), l = Math.hypot(...n);
        id.push(g.v(q.map((x, j) => x + (n[j] / l) * r), n.map((x) => x / l), p[a], p[b]));
      }
      for (let i = 0; i < 11; i++) if (i % 4 < 3) g.quad(id[i], id[i + 1], id[i + 5], id[i + 4]);
    }
  }
  return g;
}

/** A profile's pieces [o, h, normal o, normal h, metres along], two ends each: soft where it bends gently, else creased. */
interface Facet { a: Point; b: Point; no: number; nh: number; s: number; e: number }
function facets(profile: readonly Point[]): number[][][] {
  const segs: Facet[] = [];
  let s = 0;
  for (let k = 1; k < profile.length; k++) {
    const [a, b] = [profile[k - 1], profile[k]], o = b[0] - a[0], h = b[1] - a[1], l = Math.hypot(o, h) || 1e-6;
    segs.push({ a, b, no: h / l, nh: -o / l, s, e: (s += l) });
  }
  const bend = (f: Facet, g: Facet | undefined) => {
    if (!g || f.no * g.no + f.nh * g.nh < 0.72) return [f.no, f.nh];
    const l = Math.hypot(f.no + g.no, f.nh + g.nh);
    return [(f.no + g.no) / l, (f.nh + g.nh) / l];
  };
  return segs.map((f, k) => [[...f.a, ...bend(f, segs[k - 1]), f.s], [...f.b, ...bend(f, segs[k + 1]), f.e]]);
}
/** Draws a profile [[out, up], ...] along runs of stations { p(o, h), d(o, h), s }; its outer face is on the right of its
 *  way. A run is smooth from end to end; two runs meet in a crease. */
export function sweep(profile: readonly Point[], runs: readonly (readonly Station[])[]): Mesher {
  const g = mesher();
  for (const run of runs) {
    for (const f of facets(profile)) {
      let last: number[] | null = null;
      for (const st of run) {
        const row: number[] = f.map(([o, h, no, nh, s]) => g.v(st.p(o, h), st.d(no, nh), st.s, s));
        if (last) g.quad(last[0], row[0], row[1], last[1]);
        last = row;
      }
    }
  }
  return g;
}
/** The same shape with its picture turned a quarter: wood runs along a moulding, not across it. */
export const grain = (g: Shape): Shape => ({ ...g, u: g.u.map((_, k) => g.u[k ^ 1]) });
/** Turned on a lathe: profile [[radius, height], ...] from the bottom up. `flutes` cuts that many grooves. */
export function turned(profile: readonly Point[], seg = 16, a0 = 0, a1 = TAU, flutes = 0): Mesher {
  const R = Math.max(...profile.map((q) => q[0])), run: Station[] = [];
  for (let k = 0; k <= seg; k++) {
    const a = a0 + ((a1 - a0) * k) / seg, s = Math.sin(a), c = Math.cos(a);
    const cutIn = flutes ? Math.abs(Math.sin((a * flutes) / 2)) : 1, f = flutes ? 0.9 + 0.1 * Math.sqrt(cutIn) : 1;
    const lean = flutes ? 0.75 * Math.cos((a * flutes) / 2) * Math.sign(Math.sin((a * flutes) / 2)) : 0;
    const x = s - lean * c, z = c + lean * s, l = Math.hypot(x, z);
    run.push({ p: (o, h) => [o * f * s, h, o * f * c], d: (o, h) => [(o * x) / l, h, (o * z) / l], s: a * R });
  }
  return sweep(profile, [run]);
}
export const rod = (r: number, len: number, seg = 8): Mesher => turned([[r, 0], [r, len]], seg);
/** A ball, or only the `half` of it that faces +z. */
export const ball = (r = 1, seg = 12, rows = 8, half = false): Mesher => turned(Array.from({ length: rows + 1 }, (_, k) => {
  const a = (k / rows) * Math.PI;
  return [r * Math.sin(a), -r * Math.cos(a)];
}), seg, half ? -Math.PI / 2 : 0, half ? Math.PI / 2 : TAU);
/** A nail's head, 18 triangles, standing toward +z. */
export function stud(r: number): Mesher {
  const g = turned([[r, 0], [r * 0.72, r * 0.6], [0, r * 0.85]], 6);
  for (const l of [g.p, g.n]) for (let k = 0; k < l.length; k += 3) [l[k + 1], l[k + 2]] = [-l[k + 2], l[k + 1]];
  return g;
}
/** A plain box, 12 triangles, for what shows only its front. */
export const board = (w: number, h: number, d: number): Mesher => block(w, h, d, 0, true);
/** A pipe through points. */
export function tube(points: readonly V3[], r: number, seg = 6, steps = 0): Shape {
  const c = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.3);
  return from(new THREE.TubeGeometry(c, steps || points.length * 4, r, seg), c.getLength(), TAU * r);
}
/**
 * A flat outline (with holes) cut from a board `depth` thick, its front edges bevelled; its back lies at z = 0 and is left
 * out unless `back`. With no depth it is only its face, for an inlay.
 */
export function slab(outline: readonly Point[], depth: number, bevel = 0.015, holes: readonly (readonly Point[])[] = [], back = false): Mesher {
  if (depth < 0.015) bevel = 0;
  const g = mesher(), rings: [THREE.Vector2[], number[][]][] = [], front: THREE.Vector2[][] = [];
  [outline, ...holes].forEach((ring, w) => {
    const l = ring.map((q) => new THREE.Vector2(q[0], q[1]));
    if (THREE.ShapeUtils.isClockWise(l) === (w === 0)) l.reverse();
    const n = l.length, b1 = w ? 0 : bevel, out = l.map((q, k) => { const r = l[(k + 1) % n], d = Math.hypot(r.x - q.x, r.y - q.y) || 1; return [(r.y - q.y) / d, -(r.x - q.x) / d]; });
    // Each corner moves in along both its edges by the bevel; a sharp one no further than twice that.
    front.push(l.map((q, k) => { const a = out[(k + n - 1) % n], b = out[k], f = b1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return new THREE.Vector2(q.x - (a[0] + b[0]) * f, q.y - (a[1] + b[1]) * f); }));
    rings.push([l, out]);
  });
  const flat = front.flat(), faces = THREE.ShapeUtils.triangulateShape(front[0], front.slice(1)), z = depth - bevel;
  const face = (h: number, s: number) => { const ids = flat.map((q) => g.v([q.x, q.y, h], [0, 0, s], q.x, q.y)); for (const f of faces) g.tri(ids[f[0]], ids[f[1]], ids[f[2]]); };
  face(depth, 1);
  if (back) face(0, -1);
  if (depth < 0.015) return g;
  rings.forEach(([l, out], w) => {
    const n = l.length;
    for (let k = 0, s = 0; k < n; k++) {
      const j = (k + 1) % n, q = l[k], r = l[j], d = Math.hypot(r.x - q.x, r.y - q.y), o = out[k];
      const bend = (e: number[]) => { const c = o[0] * e[0] + o[1] * e[1]; if (c < 0.75) return o; const m = Math.hypot(o[0] + e[0], o[1] + e[1]); return [(o[0] + e[0]) / m, (o[1] + e[1]) / m]; };
      const a = bend(out[(k + n - 1) % n]), b = bend(out[j]), id = (v: THREE.Vector2, m: number[], h: number, t: number, up = 0) => g.v([v.x, v.y, h], [m[0] * (1 - up), m[1] * (1 - up), up], t, h);
      const top = [id(q, a, w ? depth : z, s), id(r, b, w ? depth : z, s + d)];
      g.quad(id(q, a, 0, s), id(r, b, 0, s + d), top[1], top[0]);
      if (bevel && !w) g.quad(top[0], top[1], id(front[w][j], b, depth, s + d, 0.75), id(front[w][k], a, depth, s, 0.75));
      s += d;
    }
  });
  return g;
}
export const circle = (r: number, seg = 24): Point[] => Array.from({ length: seg }, (_, k) => [r * Math.cos((k / seg) * TAU), r * Math.sin((k / seg) * TAU)]);
/** A round-headed opening w wide, h high over y = 0, as an outline. */
export const arch = (w: number, h: number, seg = 14): Point[] => [[-w / 2, 0], [w / 2, 0],
  ...Array.from({ length: seg + 1 }, (_, k) => [(w / 2) * Math.cos((k / seg) * Math.PI), h - w / 2 + (w / 2) * Math.sin((k / seg) * Math.PI)])];

/** A polygon cut to a convex outline that runs anticlockwise. */
export function clip(poly: readonly Point[], outline: readonly Point[]): readonly Point[] {
  let out = poly;
  for (let k = 0; k < outline.length && out.length; k++) {
    const [ax, ay] = outline[k], [bx, by] = outline[(k + 1) % outline.length];
    const side = (q: Point) => (bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax), next: Point[] = [];
    for (let j = 0; j < out.length; j++) {
      const p = out[j], q = out[(j + 1) % out.length], sp = side(p), sq = side(q);
      if (sp >= -1e-9) next.push(p);
      if ((sp > 1e-9 && sq < -1e-9) || (sp < -1e-9 && sq > 1e-9)) { const t = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    out = next;
  }
  return out;
}
export const steps = (a: number, b: number, step: number): number[] => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n); };
/** A flat sheet in x and y, facing +z: the cells of a grid, cut to an outline, without those `skip` names; `tint(x, y, i, j)`
 *  gives a corner's colour [r, g, b], which may be over 1 for what glows. */
export function pave(outline: readonly Point[] | null, xs: readonly number[], ys: readonly number[], skip: ((x: number, y: number) => boolean) | null = null, tint: ((x: number, y: number, i: number, j: number) => Point) | null = null): Mesher {
  const g = mesher();
  const c: number[] = [];
  if (tint) g.c = c;
  for (let i = 1; i < xs.length; i++) {
    for (let j = 1; j < ys.length; j++) {
      if (skip?.((xs[i] + xs[i - 1]) / 2, (ys[j] + ys[j - 1]) / 2)) continue;
      let poly: readonly Point[] = [[xs[i - 1], ys[j - 1]], [xs[i], ys[j - 1]], [xs[i], ys[j]], [xs[i - 1], ys[j]]];
      if (outline) poly = clip(poly, outline);
      if (poly.length < 3) continue;
      g.fan(poly.map(([x, y]) => { if (tint) c.push(...tint(x, y, i, j)); return g.v([x, y, 0], [0, 0, 1], x, y); }));
    }
  }
  return g;
}
/** Lays a flat sheet over a curved face: f(x, y) is where a point of it goes. */
export function morph(g: Shape, f: (x: number, y: number) => Point): Shape {
  const p: number[] = [], n: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), e = 0.004;
  for (let k = 0; k < g.p.length; k += 3) {
    const x = g.p[k], y = g.p[k + 1], o = f(x, y), l = f(x - e, y), r = f(x + e, y), d = f(x, y - e), u = f(x, y + e);
    a.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]).cross(b.set(u[0] - d[0], u[1] - d[1], u[2] - d[2])).normalize();
    p.push(...o); n.push(a.x, a.y, a.z);
  }
  return { ...g, p, n };
}
/** Stations along a flat path [x, y, off x, off y]: a profile's `out` goes along the off direction, its `up` toward +z. */
export function along(path: readonly Point[], close = false): Station[][] {
  let s = 0;
  const pts = close ? [...path, path[0]] : path;
  return [pts.map(([x, y, a, b], k) => {
    if (k) s += Math.hypot(x - pts[k - 1][0], y - pts[k - 1][1]);
    return { p: (o, h) => [x + a * o, y + b * o, h], d: (o, h) => [a * o, b * o, h], s };
  })];
}
export const roundPath = (r: number, seg = 28): Point[] => circle(1, seg).map(([c, s]) => [c * r, s * r, c, s]);
export const archPath = (w: number, h: number, seg = 14, foot = 0): Point[] => [[w / 2, foot, 1, 0],
  ...Array.from({ length: seg + 1 }, (_, k) => { const a = (k / seg) * Math.PI; return [(w / 2) * Math.cos(a), h - w / 2 + (w / 2) * Math.sin(a), Math.cos(a), Math.sin(a)]; }), [-w / 2, foot, -1, 0]];
/** A flat ribbon `w` wide along points, `lift` over the ground: inlays. */
export function ribbon(points: readonly Point[], w: number, lift = 0): Mesher {
  const path = points.map(([x, y], k) => {
    const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [x, y, (b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  return sweep([[w / 2, lift], [-w / 2, lift]], along(path));
}

// ---------------------------------------------------------------------------------------------- laying shapes down

export function makeKit(seed: number): Kit {
  const bins: Kit['bins'] = new Map(), rand = seeded(seed), v = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3();
  /** A tint is a colour, or [r, g, b] in light where a dark picture needs more than white. */
  const hand: Kit['hand'] = (frame, shade = null) => {
    const put = (mat: Stuff, g: Shape, at: Place = [], tint: Tint = '#ffffff') => {
      let bin = bins.get(mat);
      if (!bin) bins.set(mat, bin = { p: [], n: [], u: [], c: [], i: [] });
      const m = frame.clone().multiply(T(...at)), base = bin.p.length / 3, turn = m.determinant() < 0;
      nm.getNormalMatrix(m);
      if (typeof tint === 'string') c.set(tint); else c.setRGB(...tint);
      // Two boards off one shape must not show the same knot, nor quite the same colour.
      const ou = rand() * 7, ov = rand() * 7, lit = mat === 'glow' || mat === 'pane' ? 1 : 0.94 + rand() * 0.12;
      for (let k = 0, w = 0; k < g.p.length; k += 3, w += 2) {
        v.set(g.p[k], g.p[k + 1], g.p[k + 2]).applyMatrix4(m);
        const s = lit * (shade && mat !== 'glow' && mat !== 'pane' ? shade(v.x, v.y, v.z) : 1);
        bin.p.push(v.x, v.y, v.z);
        v.set(g.n[k], g.n[k + 1], g.n[k + 2]).applyMatrix3(nm).normalize();
        bin.n.push(v.x, v.y, v.z);
        bin.u.push(g.u[w] + ou, g.u[w + 1] + ov);
        bin.c.push(c.r * s * (g.c ? g.c[k] : 1), c.g * s * (g.c ? g.c[k + 1] : 1), c.b * s * (g.c ? g.c[k + 2] : 1));
      }
      for (let k = 0; k < g.i.length; k += 3) bin.i.push(base + g.i[k], base + g.i[k + (turn ? 2 : 1)], base + g.i[k + (turn ? 1 : 2)]);
    };
    put.at = (...t: Place) => hand(frame.clone().multiply(T(...t)), shade);
    put.rand = rand;
    return put;
  };
  return { hand, bins };
}
