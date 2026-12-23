// kit.mjs: shapes with smooth normals, written straight into the ship's one sheet of stuffs (sheet.json). A Mesh is plain
// arrays; every builder adds to one. A stuff is { row, tint } made by stuff(): metres along the row's length, metres
// across it, tinted so the row's mean comes out at the palette's colour.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
export const PAL = read('./palette.json');
export const SHEET = read('./sheet.json');
const V3 = THREE.Vector3;
export const v3 = (x, y, z) => new V3(x, y, z);

/** A seeded random, so a rebuild is the same file. */
export function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const rnd = random(11);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const PAD = 2.5;
/** What a face is made of: a row of the sheet and a palette colour, `shade` lighter or darker. */
export function stuff(row, colour, shade = 1) {
  const r = SHEET.rows[row];
  const c = new THREE.Color(PAL[colour] ?? colour);
  return { row, v0: (r.y + PAD) / SHEET.size, vh: (r.h - 2 * PAD) / SHEET.size, m: r.m, tint: [c.r, c.g, c.b].map((x, i) => Math.min(1, x * shade / r.mean[i])) };
}
/** One of the six planks, a little lighter or darker than its neighbour. */
export function plank(colour, spread = 0.1, shade = 1) {
  return stuff(`plank${Math.floor(rnd() * 6)}`, colour, shade * (1 + (rnd() * 2 - 1) * spread));
}
const pingpong = (x) => { const t = Math.abs(x) % 2; return t > 1 ? 2 - t : t; };

export class Mesh {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; this.keep = []; this.open = []; }
  get count() { return this.p.length / 3; }
  /** u in metres along the stuff, k 0..1 across its row. */
  vert(p, n, s, u, k, shade = 1) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z);
    this.uv.push(u / SHEET.u, s.v0 + s.vh * k);
    this.c.push(s.tint[0] * shade, s.tint[1] * shade, s.tint[2] * shade);
    return this.count - 1;
  }
  tri(a, b, c) {
    if (a === b || b === c || a === c) return;
    const P = this.p, ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
    const bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    if (x * x + y * y + z * z < 1e-13) return;
    // Wound the way its normals look, so no builder has to care.
    const N = this.n, d = x * (N[a * 3] + N[b * 3] + N[c * 3]) + y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Add another mesh, moved by `m` (a Matrix4) or bent by `bend(point, normal)`. */
  add(o, m = null, bend = null) {
    const at = this.count, p = v3(), n = v3();
    if (o.whole) this.keep.push([at, at + o.count]);   // carved work, thinned already
    for (const [a, z] of o.wide ? [[0, o.count]] : o.open) this.open.push([at + a, at + z]);   // broad faces with corners only at their rim: the rim's shade is not theirs
    const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    const flip = m && m.determinant() < 0;
    for (let k = 0; k < o.count; k++) {
      p.fromArray(o.p, k * 3); n.fromArray(o.n, k * 3);
      if (m) { p.applyMatrix4(m); n.applyMatrix3(nm).normalize(); }
      if (bend) bend(p, n);
      this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z);
    }
    this.uv.push(...o.uv);
    this.c.push(...o.c);
    for (let k = 0; k < o.i.length; k += 3) {
      const [a, b, c] = [o.i[k], o.i[k + 1], o.i[k + 2]];
      if (flip) this.i.push(at + a, at + c, at + b); else this.i.push(at + a, at + b, at + c);
    }
    return this;
  }
}

export const move = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v3(sx, sy, sz));
/** Stand a thing built along +y from `a` to `b`. */
export function along(a, b) {
  const d = b.clone().sub(a);
  return new THREE.Matrix4().compose(a.clone(), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.clone().normalize()), v3(1, 1, 1));
}

/** A box with rounded edges, its middle at the origin. The grain runs along its longest side (or `grain` 0, 1, 2). */
export function box(w, h, d, s, { bevel = 0.012, grain = null, cuts = 1 } = {}) {
  const m = new Mesh(), half = [w / 2, h / 2, d / 2], b = Math.min(bevel, ...half.map((x) => x * 0.95));
  const size = [w, h, d], g = grain ?? size.indexOf(Math.max(...size));
  const u0 = rnd() * SHEET.u, id = {};
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
    const [a, c] = [0, 1, 2].filter((q) => q !== ax);
    const ua = ax === g ? (size[a] >= size[c] ? a : c) : g, va = ua === a ? c : a;
    const span = Math.min(1, size[va] / s.m), k0 = rnd() * (1 - span);
    const n = v3(); n.setComponent(ax, sg);
    const row = [];
    for (let e = 0; e <= cuts; e++) for (const sv of [-1, 1]) {
      const p = v3(); const uu = mix(-1, 1, e / cuts);
      p.setComponent(ax, sg * half[ax]); p.setComponent(ua, uu * (half[ua] - b)); p.setComponent(va, sv * (half[va] - b));
      const q = m.vert(p, n, s, u0 + p.getComponent(ua), k0 + span * (sv * 0.5 + 0.5));
      row.push(q);
      if (e === 0 || e === cuts) { const sgn = [0, 0, 0]; sgn[ax] = sg; sgn[ua] = Math.sign(uu); sgn[va] = sv; id[`${ax}:${sgn}`] = q; }
      if (cuts > 1) (id[`edge:${ax}:${sg}:${va}:${sv}`] ||= []).push(q);
    }
    for (let e = 0; e < cuts; e++) m.quad(row[e * 2], row[e * 2 + 2], row[e * 2 + 3], row[e * 2 + 1]);
  }
  for (let ax = 0; ax < 3; ax++) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {   // the twelve edges
    const [a, c] = [0, 1, 2].filter((q) => q !== ax);
    const run1 = id[`edge:${a}:${s1}:${c}:${s2}`], run2 = id[`edge:${c}:${s2}:${a}:${s1}`];
    if (cuts > 1 && run1 && run2) { for (let e = 0; e < cuts; e++) m.quad(run1[e], run1[e + 1], run2[e + 1], run2[e]); continue; }
    const at = (face, e) => { const sg = [0, 0, 0]; sg[ax] = e; sg[a] = s1; sg[c] = s2; return id[`${face}:${sg}`]; };
    m.quad(at(a, -1), at(a, 1), at(c, 1), at(c, -1));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) m.tri(id[`0:${x},${y},${z}`], id[`1:${x},${y},${z}`], id[`2:${x},${y},${z}`]);
  return m;
}

/** Turned work round +y: `profile` is [radius, y] pairs; a turn sharper than `hard` degrees keeps its edge. `flute` lets
 *  the radius change round the circle. */
export function lathe(profile, s, { sides = 14, hard = 38, bands = null, flute = null, arc = Math.PI * 2, up = false } = {}) {
  const m = new Mesh();
  // Listed from the top or the bottom, its skin faces out; `up` is for a flat top, which has no out.
  const turn = [...profile, [0, profile.at(-1)[1]], [0, profile[0][1]]].reduce((a, p, i, l) => { const q = l[(i + 1) % l.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const P = (up ? profile[0][0] < profile.at(-1)[0] : turn < 0) ? [...profile].reverse() : profile;
  const slope = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
  const u0 = rnd() * SHEET.u;
  let run = rnd() * 0.3;
  const rmax = Math.max(...P.map((q) => q[0]));
  for (let k = 0; k < P.length - 1; k++) {
    const st = bands ? bands(k) : s;
    const n1 = slope(P[k], P[k + 1]), len = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
    if (len < 1e-6) continue;
    const ends = [k, k + 1].map((q) => {
      const o = q === k ? (k > 0 ? slope(P[k - 1], P[k]) : n1) : (k + 2 < P.length ? slope(P[k + 1], P[k + 2]) : n1);
      const c = o[0] * n1[0] + o[1] * n1[1];
      return c > Math.cos(hard * Math.PI / 180) ? [(o[0] + n1[0]) / 2, (o[1] + n1[1]) / 2] : n1;
    });
    const ring = ends.map((n, e) => {
      const [r, y] = P[k + e], out = [];
      for (let q = 0; q <= sides; q++) {
        const a = q / sides * arc, R = r * (flute ? flute(a, y) : 1);
        out.push(m.vert(v3(Math.sin(a) * R, y, Math.cos(a) * R), v3(Math.sin(a) * n[0], n[1], Math.cos(a) * n[0]).normalize(), st, u0 + a * rmax, pingpong((run + e * len) / st.m)));
      }
      return out;
    });
    for (let q = 0; q < sides; q++) m.quad(ring[0][q], ring[0][q + 1], ring[1][q + 1], ring[1][q]);
    run += len;
  }
  return m;
}

/** A line of points as evenly turning frames. */
function frames(pts, closed = false) {
  const n = pts.length, T = pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    return b.clone().sub(a).normalize();
  });
  const N = [];
  let side = Math.abs(T[0].y) > 0.9 ? v3(1, 0, 0) : v3(0, 1, 0);
  for (let i = 0; i < n; i++) { side = side.clone().addScaledVector(T[i], -side.dot(T[i])).normalize(); N.push(side); }
  return { T, N, B: T.map((t, i) => t.clone().cross(N[i])) };
}

/** A rope, a spar, a branch: a round thing through points. `r` a number or r(0..1). */
export function tube(pts, r, s, { sides = 6, caps = false, closed = false, wraps = null } = {}) {
  const m = new Mesh(), F = frames(pts, closed), n = pts.length, R = typeof r === 'number' ? () => r : r;
  const u0 = rnd() * SHEET.u, rows = [], w = wraps ?? Math.max(1, Math.round(2 * Math.PI * R(0.5) / s.m)) * 2;
  let u = u0;
  for (let i = 0; i <= (closed ? n : n - 1); i++) {
    const q = i % n;
    if (i) u += pts[q].distanceTo(pts[i - 1]);
    const k = i / (closed ? n : n - 1), rr = R(k), row = [];
    for (let a = 0; a <= sides; a++) {
      const t = a / sides * Math.PI * 2, d = F.N[q].clone().multiplyScalar(Math.cos(t)).addScaledVector(F.B[q], Math.sin(t));
      row.push(m.vert(pts[q].clone().addScaledVector(d, rr), d, s, u, s.row === 'rope' ? a / sides : pingpong(a / sides * w)));
    }
    rows.push(row);
  }
  for (let i = 0; i + 1 < rows.length; i++) for (let a = 0; a < sides; a++) m.quad(rows[i][a], rows[i][a + 1], rows[i + 1][a + 1], rows[i + 1][a]);
  if (caps) for (const e of [0, n - 1]) {
    const d = F.T[e].clone().multiplyScalar(e ? 1 : -1), rr = R(e ? 1 : 0);
    const mid = m.vert(pts[e].clone().addScaledVector(d, rr * 0.25), d, s, u0, 0.5), ring = [];
    for (let a = 0; a <= sides; a++) { const t = a / sides * Math.PI * 2, o = F.N[e].clone().multiplyScalar(Math.cos(t)).addScaledVector(F.B[e], Math.sin(t)); ring.push(m.vert(pts[e].clone().addScaledVector(o, rr), o.clone().multiplyScalar(0.5).add(d).normalize(), s, u0 + Math.cos(t) * rr, 0.5 + clamp(Math.sin(t) * rr / s.m, -0.5, 0.5))); }
    for (let a = 0; a < sides; a++) m.tri(mid, ring[a], ring[a + 1]);
  }
  return m;
}
/** A slack line between two points, hanging `sag` metres. */
export function slack(a, b, sag, n = 8) { return Array.from({ length: n + 1 }, (_, i) => { const k = i / n; return a.clone().lerp(b, k).add(v3(0, -sag * 4 * k * (1 - k), 0)); }); }

/** A moulding: `shape` is a closed line of [across, up] (metres), swept along `path` whose points carry { p, x, y } (the
 *  shape's across and up there). Edges of the shape turning less than `hard` degrees are smooth. */
export function sweep(shape, path, s, { hard = 40, caps = true, uOf = null } = {}) {
  const m = new Mesh(), n = shape.length, u0 = rnd() * SHEET.u;
  const edge = shape.map((p, i) => { const q = shape[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l, l]; });
  let area = 0;
  for (let i = 0; i < n; i++) { const q = shape[(i + 1) % n]; area += shape[i][0] * q[1] - q[0] * shape[i][1]; }
  if (area < 0) edge.forEach((e) => { e[0] *= -1; e[1] *= -1; });
  const cos = Math.cos(hard * Math.PI / 180);
  const nAt = (i, e) => { const a = edge[e], b = edge[i === e ? (e - 1 + n) % n : (e + 1) % n]; const c = a[0] * b[0] + a[1] * b[1]; return c > cos ? [a[0] + b[0], a[1] + b[1]] : a; };
  let run = 0;
  const L = [0];
  for (let k = 1; k < path.length; k++) L.push(L[k - 1] + path[k].p.distanceTo(path[k - 1].p));
  for (let e = 0; e < n; e++) {
    const rows = [e, e + 1].map((i, side) => {
      const q = shape[i % n], nn = nAt(i, e);
      return path.map((f, k) => m.vert(f.p.clone().addScaledVector(f.x, q[0]).addScaledVector(f.y, q[1]), f.x.clone().multiplyScalar(nn[0]).addScaledVector(f.y, nn[1]).normalize(), s, u0 + (uOf ? uOf(k) : L[k]), pingpong((run + side * edge[e][2]) / s.m)));
    });
    for (let k = 0; k + 1 < path.length; k++) m.quad(rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]);
    run += edge[e][2];
  }
  if (caps) for (const k of [0, path.length - 1]) {
    const f = path[k], o = path[k ? k - 1 : 1], d = f.p.clone().sub(o.p).normalize();
    const idx = shape.map((q) => m.vert(f.p.clone().addScaledVector(f.x, q[0]).addScaledVector(f.y, q[1]), d, s, u0 + q[0], clamp(q[1] / s.m * 0.5 + 0.5)));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(shape.map((q) => new THREE.Vector2(...q)), [])) m.tri(idx[a], idx[b], idx[c]);
  }
  return m;
}

/** A flat outline ([x, y], closed) standing out along +z from 0 to `depth`, its front edge eased by `bevel`. */
export function plate(line, depth, s, { bevel = 0.012, holes = [], hard = 40, back = false, grain = 'x' } = {}) {
  const m = new Mesh();
  const u0 = rnd() * SHEET.u, k0 = rnd() * 0.4;
  const uk = (x, y) => (grain === 'x' ? [u0 + x, pingpong(y / s.m + k0)] : [u0 + y, pingpong(x / s.m + k0)]);
  const area = (l) => l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const rings = [line, ...holes].map((l, h) => ((area(l) > 0) === (h === 0) ? l : [...l].reverse()));
  const front = [];
  const inner = rings.map((l) => {
    const n = l.length;
    const N = l.map((p, i) => { const q = l[(i + 1) % n], d = [q[0] - p[0], q[1] - p[1]], r = Math.hypot(...d) || 1; return [d[1] / r, -d[0] / r]; });
    const pin = l.map((p, i) => { const a = N[(i - 1 + n) % n], b = N[i], k = 1 + a[0] * b[0] + a[1] * b[1]; const o = [(a[0] + b[0]) / Math.max(0.35, k), (a[1] + b[1]) / Math.max(0.35, k)]; return [p[0] - o[0] * bevel, p[1] - o[1] * bevel]; });
    const cos = Math.cos(hard * Math.PI / 180);
    const nz = v3(0, 0, 1);
    const top = pin.map((p) => m.vert(v3(p[0], p[1], depth), nz, s, ...uk(...p)));
    let run = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = N[(i - 1 + n) % n], b = N[i], c = N[j];
      const na = a[0] * b[0] + a[1] * b[1] > cos ? v3(a[0] + b[0], a[1] + b[1], 0).normalize() : v3(b[0], b[1], 0);
      const nb = c[0] * b[0] + c[1] * b[1] > cos ? v3(c[0] + b[0], c[1] + b[1], 0).normalize() : v3(b[0], b[1], 0);
      const len = Math.hypot(l[j][0] - l[i][0], l[j][1] - l[i][1]);
      const w = (p, z, nn, u, k) => m.vert(v3(p[0], p[1], z), nn, s, u0 + u, k);
      const e0 = w(l[i], depth - bevel, na, run, 0.2), e1 = w(l[j], depth - bevel, nb, run + len, 0.2);
      const g0 = w(l[i], 0, na, run, 0.2 + Math.min(0.7, depth / s.m)), g1 = w(l[j], 0, nb, run + len, 0.2 + Math.min(0.7, depth / s.m));
      m.quad(top[i], top[j], e1, e0);
      m.quad(e0, e1, g1, g0);
      run += len;
    }
    front.push(...top);
    return pin;
  });
  const V = inner.map((l) => l.map((p) => new THREE.Vector2(...p)));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) m.tri(front[a], front[b], front[c]);
  if (back) {
    const nz = v3(0, 0, -1), all = rings.flat(), idx = all.map((p) => m.vert(v3(p[0], p[1], 0), nz, s, ...uk(...p)));
    const W = rings.map((l) => l.map((p) => new THREE.Vector2(...p)));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(W[0], W.slice(1))) m.tri(idx[a], idx[b], idx[c]);
  }
  return m;
}

/** A smooth closed line through points; a point with a third number is a corner. */
export function curve(pts, { closed = true, k = 5 } = {}) {
  const n = pts.length, out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const pa = (closed || i) && !a[2] ? pts[(i - 1 + n) % n] : a, nb = (closed || i + 2 < n) && !b[2] ? pts[(i + 2) % n] : b;
    for (let j = 0; j < k; j++) {
      const t = j / k, h = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2];
      out.push([0, 1].map((q) => h[0] * a[q] + h[1] * (b[q] - pa[q]) / 2 + h[2] * b[q] + h[3] * (nb[q] - a[q]) / 2));
    }
  }
  if (!closed) out.push(pts[n - 1].slice(0, 2));
  return out;
}
export const mirrored = (half) => [...half, ...half.filter((p) => p[0] > 1e-6).reverse().map((p) => [-p[0], ...p.slice(1)])];

await MeshoptSimplifier.ready;
/** Soft clay: the zero surface of `field(x, y, z)` (metres, negative inside) in a box of cells `cell`
 *  wide, then thinned to the share `keep` of its triangles where it is flattest. */
export function clay(field, lo, hi, cell, s, { tint = null, keep = 1 } = {}) {
  const N = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cell) + 1), at = (i, j, k) => (i * N[1] + j) * N[2] + k;
  const F = new Float32Array(N[0] * N[1] * N[2]);
  for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) for (let k = 0; k < N[2]; k++) F[at(i, j, k)] = field(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const m = new Mesh(), id = new Int32Array(F.length).fill(-1);
  const E = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
  const g = v3(), e = cell * 0.35;
  for (let i = 0; i + 1 < N[0]; i++) for (let j = 0; j + 1 < N[1]; j++) for (let k = 0; k + 1 < N[2]; k++) {
    const p = v3(); let hits = 0;
    for (const [a, b, c, d, f, h] of E) {
      const x = F[at(i + a, j + b, k + c)], y = F[at(i + d, j + f, k + h)];
      if (x < 0 === y < 0) continue;
      const t = x / (x - y); p.x += i + mix(a, d, t); p.y += j + mix(b, f, t); p.z += k + mix(c, h, t); hits++;
    }
    if (!hits) continue;
    p.multiplyScalar(cell / hits); p.x += lo[0]; p.y += lo[1]; p.z += lo[2];
    for (let r = 0; r < 2; r++) {   // onto the true surface
      g.set(field(p.x + e, p.y, p.z) - field(p.x - e, p.y, p.z), field(p.x, p.y + e, p.z) - field(p.x, p.y - e, p.z), field(p.x, p.y, p.z + e) - field(p.x, p.y, p.z - e)).multiplyScalar(1 / (2 * e));
      p.addScaledVector(g, -clamp(field(p.x, p.y, p.z) / Math.max(0.2, g.lengthSq()), -cell * 0.4, cell * 0.4));
    }
    id[at(i, j, k)] = m.vert(p, g.normalize(), tint ? tint(p) : s, p.z * 1.4 + p.y, pingpong((p.x + p.y * 0.6) / s.m));
  }
  for (let i = 1; i + 1 < N[0]; i++) for (let j = 1; j + 1 < N[1]; j++) for (let k = 1; k + 1 < N[2]; k++) {
    const a = F[at(i, j, k)] < 0;
    if (a !== F[at(i + 1, j, k)] < 0) m.quad(id[at(i, j, k)], id[at(i, j - 1, k)], id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)]);
    if (a !== F[at(i, j + 1, k)] < 0) m.quad(id[at(i, j, k)], id[at(i - 1, j, k)], id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)]);
    if (a !== F[at(i, j, k + 1)] < 0) m.quad(id[at(i, j, k)], id[at(i - 1, j, k)], id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)]);
  }
  if (keep < 1) m.i = Array.from(MeshoptSimplifier.simplify(new Uint32Array(m.i), new Float32Array(m.p), 3, Math.floor(m.i.length * keep / 3) * 3, 0.02)[0]);
  return m;
}
