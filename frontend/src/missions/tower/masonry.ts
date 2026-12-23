// masonry.ts: what the outside of the tower is laid with (outside.ts): seeded chance and noise, one heap of triangles a
// material, and the blocks, turned things, timbers, walls and mouldings that are put on the heaps.
//
// `begin` starts the chance and the heaps over, everything is `put` down, and `finish` hands the heaps over.
import * as THREE from 'three';
import type { V3 } from './shapes.ts';
import type { SurfaceName } from './surfaces.ts';

const { PI, sin, cos, abs, min, max, floor, hypot, SQRT2 } = Math;
/** What the outside is made of: a surface, leaves, lit panes, or light spilt on what is near them. */
export type Stuff = SurfaceName | 'leaf' | 'glow' | 'spill';
/** One material's triangles, corner by corner. */
export interface Heap { pos: number[]; nor: number[]; uv: number[]; col: number[] }
/** A colour over the picture, in light: over 1 where a dark picture needs it. */
export type Colour = V3;
/** A colour, or one for each corner by its place and the way it faces. */
export type Tint = Colour | ((p: THREE.Vector3, n: THREE.Vector3) => Colour);
/** [x, z] on the ground, [out, n] of a moulding, [radius, height] of a turned thing. */
type Pair = readonly number[];

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1): number => min(b, max(a, x));
export const ease = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mul = (c: Colour, k: number): Colour => [c[0] * k, c[1] * k, c[2] * k];

let seed = 7;
/** The next chance: 0 to `a`, or `a` to `b`. */
export const rnd = (a = 1, b: number | null = null): number => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return b === null ? u * a : a + u * (b - a);
};
const hash = (x: number, y: number, z: number) => { const s = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - floor(s); };
/** Smooth noise, 0 to 1. */
export const noise = (x: number, y = 0, z = 0): number => {
  const i = floor(x), j = floor(y), k = floor(z), f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k);
  const at = (a: number, b: number, c: number) => hash(i + a, j + b, k + c);
  const row = (b: number, c: number) => lerp(at(0, b, c), at(1, b, c), u);
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
};

// ------------------------------------------------------------------------------------------------ one heap a material

let bins = new Map<Stuff, Heap>();
export function begin(): void { bins = new Map(); seed = 7; }
export function finish(): Map<Stuff, Heap> { const all = bins; bins = new Map(); return all; }
const bin = (name: Stuff): Heap => {
  let b = bins.get(name);
  if (!b) bins.set(name, b = { pos: [], nor: [], uv: [], col: [] });
  return b;
};
const A = V(), B = V(), C = V(), N = V(), T = V();
const WHITE: Colour = [1, 1, 1];

/** Puts a shape down. `tint` is a colour over the picture, or (point, normal) => one. `lay`: 'face' lays the picture in
 *  metres on each flat face, 'lump' by the nearest axis (rocks), 'own' keeps the shape's uv. */
export function put(name: Stuff, geo: THREE.BufferGeometry, m: THREE.Matrix4 | null = null, tint: Tint = WHITE, lay: 'face' | 'lump' | 'own' = 'face', scale = 1): void {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (m) g.applyMatrix4(m);
  const p = g.attributes.position, n = g.attributes.normal, w = g.attributes.uv, o = bin(name);
  for (let i = 0; i < p.count; i += 3) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2);
    N.copy(B).sub(A).cross(T.copy(C).sub(A)).normalize();
    const flat = abs(N.y) > 0.75, t = flat ? V(1, 0, 0) : V(N.z, 0, -N.x).normalize(), b = flat ? V(0, 0, -1) : N.clone().cross(t);
    const lumpX = abs(N.x) > abs(N.z);
    for (const [q, P] of [[i, A], [i + 1, B], [i + 2, C]] as const) {
      o.pos.push(P.x, P.y, P.z);
      T.fromBufferAttribute(n, q); o.nor.push(T.x, T.y, T.z);
      if (lay === 'own') o.uv.push(w.getX(q), w.getY(q));
      else if (lay === 'lump' && !flat) o.uv.push((lumpX ? P.z : P.x) * scale, P.y * scale);
      else o.uv.push(P.dot(t) * scale, P.dot(b) * scale);
      const c = typeof tint === 'function' ? tint(P, T) : tint;
      o.col.push(c[0], c[1], c[2]);
    }
  }
}
/** One triangle turned to face `n`, lit by `n`. */
export function tri(name: Stuff, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, ca: Colour, cb = ca, cc = ca): void {
  const o = bin(name), turned = N.copy(b).sub(a).cross(T.copy(c).sub(a)).dot(n) < 0;
  for (const [p, k] of turned ? [[a, ca], [c, cc], [b, cb]] as const : [[a, ca], [b, cb], [c, cc]] as const) {
    o.pos.push(p.x, p.y, p.z); o.nor.push(n.x, n.y, n.z); o.uv.push(p.x + p.z * 0.7, p.y + p.z * 0.4); o.col.push(...k);
  }
}

// ---------------------------------------------------------------------------------------------------------- shapes

export const soup = (pos: number[]): THREE.BufferGeometry => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
/** Flat polygons round the origin, each turned to face away from it. */
export function hull(faces: readonly (readonly THREE.Vector3[])[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const f of faces) {
    const mid = f.reduce((s, p) => s.add(p), V()).divideScalar(f.length);
    const out = N.copy(f[1]).sub(f[0]).cross(T.copy(f[2]).sub(f[0])).dot(mid) > 0;
    for (let i = 1; i < f.length - 1; i++) for (const p of out ? [f[0], f[i], f[i + 1]] : [f[0], f[i + 1], f[i]]) pos.push(p.x, p.y, p.z);
  }
  return soup(pos);
}
/** A block with its edges taken off, w by h by l; `rough` knocks its corners about. */
export function block(w: number, h: number, l: number, bevel = 0.05, rough = 0): THREE.BufferGeometry {
  const s = [w / 2, h / 2, l / 2], S = [-1, 1], pts: Record<string, THREE.Vector3> = {};
  for (const x of S) for (const y of S) for (const z of S) {
    const j = [rnd(-rough, rough), rnd(-rough, rough), rnd(-rough, rough)];
    for (let a = 0; a < 3; a++) { const p = [x, y, z].map((q, i) => q * (s[i] - (i === a ? 0 : bevel)) + j[i]); pts[`${a}${x}${y}${z}`] = V(p[0], p[1], p[2]); }
  }
  const at = (a: number, v: readonly number[]) => pts[`${a}${v[0]}${v[1]}${v[2]}`], faces: THREE.Vector3[][] = [];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const sgn = (p: number, q: number, r: number) => { const v = [0, 0, 0]; v[a] = p; v[b] = q; v[c] = r; return v; };
    for (const p of S) {
      faces.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([q, r]) => at(a, sgn(p, q, r))));
      for (const q of S) faces.push([at(b, sgn(-1, p, q)), at(b, sgn(1, p, q)), at(c, sgn(1, p, q)), at(c, sgn(-1, p, q))]);
    }
  }
  for (const x of S) for (const y of S) for (const z of S) faces.push([0, 1, 2].map((a) => at(a, [x, y, z])));
  return hull(faces);
}
/** A block let into a wall: only the face that shows and its slanted edges, standing `l` proud. */
export const stud = (w: number, h: number, l: number, bevel = 0.05): THREE.BufferGeometry => {
  const x = w / 2, y = h / 2, a = x - bevel, b = y - bevel, o = [V(-x, -y, 0), V(x, -y, 0), V(x, y, 0), V(-x, y, 0)], i = [V(-a, -b, l), V(a, -b, l), V(a, b, l), V(-a, b, l)];
  return hull([i, ...o.map((p, k) => [p, o[(k + 1) % 4], i[(k + 1) % 4], i[k]])]);
};
/** A round thing from its outline [radius, height], uv in metres; `arc` radians of it from `from`. */
export function turned(outline: readonly Pair[], sides = 20, from = 0, arc = PI * 2): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(max(r, 1e-3), y)), sides, from, arc);
  const R = max(...outline.map((q) => q[0])), H = outline.reduce((s, q, i) => s + (i ? hypot(q[0] - outline[i - 1][0], q[1] - outline[i - 1][1]) : 0), 0);
  for (let i = 0, u = g.attributes.uv; i < u.count; i++) u.setXY(i, u.getX(i) * arc * R, u.getY(i) * H);
  return g;
}
export const wallPanel = (u0: number, u1: number, n0: number, n1: number, step = 1.8): THREE.BufferGeometry => new THREE.PlaneGeometry(u1 - u0, n1 - n0, max(1, Math.round((u1 - u0) / step)), max(1, Math.round((n1 - n0) / step))).translate((u0 + u1) / 2, (n0 + n1) / 2, 0);
export const at = (x: number, y: number, z: number, turnY = 0, turnZ = 0, turnX = 0): THREE.Matrix4 => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(turnX, turnY, turnZ, 'YXZ')), V(1, 1, 1));
/** A timber or a bar from one point to another. */
export function bar(name: Stuff, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, tint: Tint, bevel = 0.03): void {
  const l = b.clone().sub(a), m = new THREE.Matrix4().lookAt(b, a, abs(l.y) > l.length() * 0.95 ? V(0, 0, 1) : UP).setPosition(a.clone().add(b).multiplyScalar(0.5));
  put(name, bevel ? block(w, h, l.length(), bevel) : new THREE.BoxGeometry(w, h, l.length()), m, tint);
}

/** A face to set a window in: its frame (u along it, n up, w out of it) and the way it looks. */
export interface Face { m: THREE.Matrix4; out: THREE.Vector3 }
/** One wall of eight: which, its distance, half width and turn, and its frame. */
export interface Wall extends Face { k: number; D: number; H: number; a: number; point: (u: number, n: number, w?: number) => THREE.Vector3; side: THREE.Vector3 }
/** The eight walls of a storey, `f` metres out to the four flats and `d` to the four slants. */
export function eightWalls(f: number, d: number): Wall[] {
  return Array.from({ length: 8 }, (_, k) => {
    const D = k % 2 ? d : f, H = k % 2 ? f * SQRT2 - d : d * SQRT2 - f, a = (k * PI) / 4;
    return { k, D, H, a, m: at(0, 0, 0, a).multiply(at(0, 0, D)),
      point: (u, n, w = 0) => V(sin(a) * (D + w) + cos(a) * u, n, cos(a) * (D + w) - sin(a) * u), out: V(sin(a), 0, cos(a)), side: V(cos(a), 0, -sin(a)) };
  });
}
export const ringOf = (walls: readonly Wall[]): Pair[] => walls.map((w) => { const p = w.point(-w.H, 0); return [p.x, p.z]; });
/** A moulding run round a path of [x, z]: its section is [out, n], from low n to high. */
export function moulding(name: Stuff, path: readonly Pair[], section: readonly Pair[], tint: Tint, closed = true): void {
  const c = path.length, edge = (i: number) => { const [x, z] = path[(i + c) % c], [X, Z] = path[(i + 1 + c) % c], l = hypot(X - x, Z - z); return [-(Z - z) / l, (X - x) / l]; };
  const point = (i: number, [o, n]: Pair) => {
    const e = edge(closed || i < c - 1 ? i : i - 1), b = edge(closed || i > 0 ? i - 1 : i), k = o / (1 + e[0] * b[0] + e[1] * b[1]);
    return V(path[i % c][0] + (e[0] + b[0]) * k, n, path[i % c][1] + (e[1] + b[1]) * k);
  };
  const pos: number[] = [];
  for (let i = 0; i < (closed ? c : c - 1); i++) {
    for (let j = 0; j < section.length - 1; j++) {
      const [p, q, r, s] = [point(i, section[j]), point((i + 1) % (closed ? c : c + 1), section[j]), point((i + 1) % (closed ? c : c + 1), section[j + 1]), point(i, section[j + 1])];
      for (const v of [p, q, r, p, r, s]) pos.push(v.x, v.y, v.z);
    }
  }
  put(name, soup(pos), null, tint);
}
