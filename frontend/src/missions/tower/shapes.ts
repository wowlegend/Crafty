// shapes.ts: the few tools the tower's moving parts are shaped with (glass.ts, parts.ts, hazards.ts): turned, bevelled, bent
// and cut solids with smooth normals, every uv in metres as surfaces.ts wants it. The rooms have a kit of their own
// (kit.ts), which works in plain arrays.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RoomName } from './plan.ts';

export type V2 = readonly [number, number];
export type V3 = readonly [number, number, number];
/** A box to walk into or stand on, in the tower's own frame: half sizes, middle, and a turn about n. */
export interface Solid { half: readonly [number, number, number]; at: readonly [number, number, number]; turnY?: number; room?: RoomName }
/** One step of a turned profile: its radius, its height, and how much a carving swells it. */
export type Ring = readonly [r: number, y: number, carve?: number];

export const TAU = Math.PI * 2;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const ease = (v: number) => { const k = clamp01(v); return k * k * (3 - 2 * k); };
/** The same numbers every time: 0..1. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------------------- shapes, every uv in metres

export const soup = (pos: number[], uv: number[], crease: number): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return toCreasedNormals(g, crease);
};

/** Turned on the y axis. `profile`, from the bottom up the outside: [radius, y, carve]. A carve swells the ring into
 *  `lobes` lobes (below zero: flutes); `twist` winds them, radians a metre; `arc` turns only part of the way. */
export function turned(profile: readonly Ring[], seg = 24, { lobes = 0, twist = 0, arc = TAU, crease = Math.max(0.62, (1.2 * arc) / seg) }: { lobes?: number; twist?: number; arc?: number; crease?: number } = {}): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  const wide = Math.max(...profile.map((p) => p[0]));
  const at = ([r, y, carve = 0]: Ring, i: number) => {
    const a = (i / seg) * arc;
    const wave = twist ? 0.5 + 0.5 * Math.sin(lobes * a + twist * y) : Math.abs(Math.sin((lobes * a) / 2));
    const rr = r + carve * wave;
    return [rr * Math.cos(a), y, rr * Math.sin(a), a * wide];
  };
  let v = 0;
  for (let j = 0; j + 1 < profile.length; j++) {
    const p = profile[j], q = profile[j + 1], run = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const flat = Math.abs(q[1] - p[1]) < 0.3 * Math.abs(q[0] - p[0]);
    const put = (c: number[], along: number) => { pos.push(c[0], c[1], c[2]); if (flat) uv.push(c[0], c[2]); else uv.push(c[3], along); };
    for (let i = 0; i < seg; i++) {
      const a = at(p, i), b = at(q, i), c = at(q, i + 1), d = at(p, i + 1);
      if (q[0] > 1e-5) { put(a, v); put(b, v + run); put(c, v + run); }
      if (p[0] > 1e-5) { put(a, v); put(q[0] > 1e-5 ? c : b, v + run); put(d, v); }
    }
    v += run;
  }
  return soup(pos, uv, crease);
}

/** A box about the origin whose edges are cut `b` wide and shaded round. */
export function block(w: number, h: number, d: number, b = 0.02): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2], pos: number[] = [], nor: number[] = [], uv: number[] = [];
  // The corner (sx, sy, sz) as it lies on the face across `axis`.
  const corner = (s: number[], axis: number) => { const p = [0, 1, 2].map((k) => s[k] * (half[k] - (k === axis ? 0 : b))); return { p, n: [0, 1, 2].map((k) => (k === axis ? s[k] : 0)) }; };
  type Corner = ReturnType<typeof corner>;
  const tri = (a: Corner, b2: Corner, c: Corner, axis: number) => {
    const e = [0, 1, 2].map((k) => b2.p[k] - a.p[k]), f = [0, 1, 2].map((k) => c.p[k] - a.p[k]);
    const out = (e[1] * f[2] - e[2] * f[1]) * a.p[0] + (e[2] * f[0] - e[0] * f[2]) * a.p[1] + (e[0] * f[1] - e[1] * f[0]) * a.p[2];
    for (const v of out > 0 ? [a, b2, c] : [a, c, b2]) {
      pos.push(...v.p); nor.push(...v.n);
      uv.push(axis === 0 ? v.p[2] : v.p[0], axis === 1 ? v.p[2] : v.p[1]);
    }
  };
  const S = [-1, 1];
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, w2 = (ax + 2) % 3;
    const s = (a: number, b2: number, c: number) => { const o = [0, 0, 0]; o[ax] = a; o[u] = b2; o[w2] = c; return o; };
    for (const k of S) {
      const q = [corner(s(k, -1, -1), ax), corner(s(k, 1, -1), ax), corner(s(k, 1, 1), ax), corner(s(k, -1, 1), ax)];
      tri(q[0], q[1], q[2], ax); tri(q[0], q[2], q[3], ax);
      for (const m of S) { // the edge between the faces across `ax` and `u`
        const e = [corner(s(k, m, -1), ax), corner(s(k, m, 1), ax), corner(s(k, m, 1), u), corner(s(k, m, -1), u)];
        tri(e[0], e[1], e[2], ax); tri(e[0], e[2], e[3], ax);
      }
    }
  }
  for (const x of S) for (const y of S) for (const z of S) tri(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2), 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** A round bar along `points` ([x, y, z] each), `radius` a number or a function of 0..1 along it. */
export function bar(points: readonly V3[], radius: number | ((q: number) => number), sides = 8, steps = 12, { closed = false, crease = 1.2 } = {}): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  const { normals, binormals } = curve.computeFrenetFrames(steps, closed);
  const long = curve.getLength(), pos: number[] = [], uv: number[] = [], rings: number[][][] = [];
  const size = typeof radius === 'function' ? radius : () => radius;
  for (let j = 0; j <= steps; j++) {
    const c = curve.getPointAt(j / steps), r = size(j / steps), n = normals[j], b = binormals[j];
    rings.push(Array.from({ length: sides + 1 }, (_, i) => {
      const a = ((i % sides) / sides) * TAU, k = Math.cos(a) * r, l = Math.sin(a) * r;
      return [c.x + n.x * k + b.x * l, c.y + n.y * k + b.y * l, c.z + n.z * k + b.z * l, (i / sides) * TAU * size(0.5), (j / steps) * long];
    }));
  }
  const put = (v: number[]) => { pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); };
  for (let j = 0; j < steps; j++) for (let i = 0; i < sides; i++) {
    const a = rings[j][i], b = rings[j][i + 1], c = rings[j + 1][i + 1], d = rings[j + 1][i];
    put(a); put(b); put(c); put(a); put(c); put(d);
  }
  return soup(pos, uv, crease);
}

/** Any three.js geometry with its uv laid in metres, each face seen from the side it looks to. */
export function laid(g: THREE.BufferGeometry, crease = 0.5): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g, p = n.getAttribute('position'), uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z), axis = x > y && x > z ? 0 : y > z ? 1 : 2;
    for (let k = i; k < i + 3; k++) { uv[k * 2] = axis === 0 ? p.getZ(k) : p.getX(k); uv[k * 2 + 1] = axis === 1 ? p.getZ(k) : p.getY(k); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', p.clone());
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return toCreasedNormals(out, crease);
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S3 = new THREE.Vector3();
/** Moves a shape: turned (rx, ry, rz) after it is scaled, then set down at (x, y, z). Returns it. */
export function put(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale: number | V3 = 1): THREE.BufferGeometry {
  const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S3.set(...s)));
}
export const mesh = <M extends THREE.Material>(parts: THREE.BufferGeometry[], material: M, { cast = true, receive = true } = {}): THREE.Mesh<THREE.BufferGeometry, M> => {
  const m = new THREE.Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0], material);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
};
/** `make(k, angle)` n times round the y axis. */
export const around = <R>(n: number, make: (k: number, angle: number) => R, from = 0): R[] => Array.from({ length: n }, (_, k) => { const a = from + (k / n) * TAU; return make(k, a); });
/** A ball. */
export const ball = (r: number, seg = 10): THREE.BufferGeometry => turned(Array.from({ length: Math.ceil(seg / 2) + 1 }, (_, i, l = Math.ceil(seg / 2)) => [r * Math.sin((i / l) * Math.PI), -r * Math.cos((i / l) * Math.PI)]), seg, { crease: 1.5 });
/** An hourglass in half relief on the plane z = 0, facing +z, `h` tall about the origin: { gold, sand }. `split`: only the
 *  half at x < 0, for a thing that parts down its middle. */
export function emblem(h: number, depth = 0.5, seg = 10, split = false): { gold: THREE.BufferGeometry[]; sand: THREE.BufferGeometry[] } {
  const k = h / 2, scaled: V3 = [1, 1, depth], thin = Math.min(1, depth * 4);
  const half = (profile: readonly V2[]) => {
    const g = turned(profile.map(([r, y]) => [r * k, y * k]), split ? seg / 2 : seg, { arc: split ? Math.PI / 2 : Math.PI });
    if (!split) return put(g, 0, 0, 0, 0, 0, 0, scaled);
    const pos: number[] = []; // the face it parts at, which shows when it is open
    for (let j = 0; j + 1 < profile.length; j++) { const [r0, y0] = profile[j], [r1, y1] = profile[j + 1]; for (const [z, y] of [[0, y0], [0, y1], [r1, y1], [0, y0], [r1, y1], [r0, y0]]) pos.push(0, y * k, z * k); }
    return put(mergeGeometries([put(g, 0, 0, 0, 0, -Math.PI / 2), soup(pos, pos.filter((_, i) => i % 3), 0.5)]), 0, 0, 0, 0, 0, 0, scaled);
  };
  return {
    gold: [half([[0, -1], [0.66, -1], [0.7, -0.95], [0.7, -0.87], [0.62, -0.82], [0, -0.82]]), half([[0, 0.82], [0.62, 0.82], [0.7, 0.87], [0.7, 0.95], [0.66, 1], [0, 1]]),
      half([[0.06, -0.1], [0.17, -0.05], [0.17, 0.05], [0.06, 0.1]]),
      ...(split ? [-0.58] : [-0.58, 0.58]).map((x) => put(turned([[0.045 * k, -0.84 * k], [0.07 * k, 0], [0.045 * k, 0.84 * k]], 6), x * k, 0, 0.02 * thin, 0, 0, 0, [1, 1, thin]))],
    sand: [half([[0.38, -0.82], [0.47, -0.6], [0.44, -0.42], [0.3, -0.24], [0.06, -0.06], [0.06, 0.06], [0.3, 0.24], [0.44, 0.42], [0.47, 0.6], [0.38, 0.82]])],
  };
}
