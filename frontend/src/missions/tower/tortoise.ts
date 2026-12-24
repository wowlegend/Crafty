// tortoise.ts: the tower's keeper, the Slabback: an ancient tortoise with a shell of sandstone plates, moss in its
// seams, and a soft glowing heart in the middle of its belly. buildTortoise() makes it and pose() sets the whole body
// for a frame from plain numbers. It has its own frame: y up from the ground under its middle, facing +z.
// Its skin is sculpted: a distance field (rounded solids melted together) turned into a mesh once, on a skeleton,
// so neck and legs bend without a joint showing. Plates, moss and gold follow one height function over the dome.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clayOf, shaped } from './clay.ts';
import { seeded } from './shapes.ts';
import { surface } from './surfaces.ts';
import type { V2, V3 } from './shapes.ts';
import type { SurfaceName } from './surfaces.ts';
import { TAU, mix, smooth, smoothstep } from '../../utils/maths.ts';

const { PI, sin, cos, abs, min, max, hypot, sqrt, exp, floor, atan2 } = Math;
const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const at3 = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
/** Smooth noise, -1..1. */
function noise(x: number, y: number, z: number) {
  const i = floor(x), j = floor(y), k = floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const row = (b: number, c: number) => mix(at3(i, b, c), at3(i + 1, b, c), u);
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w);
}

// ------------------------------------------------------------------------------------------------ colours
type Colour = V3;
const C = (hex: string): Colour => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const blend = (a: Colour, b: Colour, t: number): Colour => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const times = (a: Colour, k: number): Colour => [a[0] * k, a[1] * k, a[2] * k];
/** The rock picture is dark; its own mean is divided out so a plate comes out the colour named here. */
const ROCK = C('#5F4736'), onRock = (hex: string): Colour => { const c = C(hex); return [c[0] / ROCK[0], c[1] / ROCK[1], c[2] / ROCK[2]]; };
const HONEY = onRock('#C08A45'), PALE = onRock('#D2A868'), RUST = onRock('#A05C32'), IVORY = onRock('#E2BF84'), LICHEN = onRock('#77803A'), SEAM = onRock('#33251A'), BELLY = onRock('#B8935F'), AMBER = onRock('#F08A2A');
const UMBER = C('#7C6248'), SAND = C('#B79A70'), CREASE = C('#33251A'), HORN = C('#CFA868'), HORN_DARK = C('#5E3D20'), MOUTH = C('#7A2F2A');

// ------------------------------------------------------------------------------------------------ sculpting
const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const ball = (x: number, y: number, z: number, r: number) => hypot(x, y, z) - r;
const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => { const k = hypot(x / a, y / b, z / c), g = hypot(x / (a * a), y / (b * b), z / (c * c)); return g < 1e-6 ? -min(a, b, c) : k * (k - 1) / g; };
/** A rod from a to b, its radius going from ra to rb. */
function rod(x: number, y: number, z: number, a: V3, b: V3, ra: number, rb: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t);
}
const lines = (from: number, to: number, size: number) => { const n = Math.ceil((to - from) / size); return Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n); };

/** How far a place is outside a solid; under 0 it is in it. */
type Field = (x: number, y: number, z: number) => number;
type Paint = (p: V3, n: V3, hollow: number) => Colour;
/** Two bones and how much of the second. */
type Share = readonly [boneA: number, boneB: number, ofB: number];
/** Surface nets: one vertex in every cell the surface passes, pulled onto it. `paint(p, n, hollow)` gives a colour, `uv(p)`
 *  metres, `bones(p)` [boneA, boneB, share of B]. */
function sculpt(field: Field, [xs, ys, zs]: readonly [number[], number[], number[]], paint: Paint, uv: (p: V3) => V2, bones?: (p: V3) => Share) {
  const nx = xs.length, ny = ys.length, nz = zs.length, val = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[id(i, j, k)] = field(xs[i], ys[j], zs[k]);
  const cell = new Int32Array(val.length).fill(-1), pos: number[] = [], nor: number[] = [], col: number[] = [], uvs: number[] = [], who: number[] = [], share: number[] = [], index: number[] = [];
  const slope = (p: V3, e = 0.004): [number, number, number, number] => { const n = [field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]), field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]), field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e)], l = hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l, l / (2 * e)]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let count = 0; const p: [number, number, number] = [0, 0, 0];
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, o = [0, 0, 0]; o[(axis + 1) % 3] = e & 1; o[(axis + 2) % 3] = (e >> 1) & 1;
      const q = [...o]; q[axis] = 1;
      const a = val[id(i + o[0], j + o[1], k + o[2])], b = val[id(i + q[0], j + q[1], k + q[2])];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b); count++;
      p[0] += mix(xs[i + o[0]], xs[i + q[0]], t); p[1] += mix(ys[j + o[1]], ys[j + q[1]], t); p[2] += mix(zs[k + o[2]], zs[k + q[2]], t);
    }
    if (!count) continue;
    for (let a = 0; a < 3; a++) p[a] /= count;
    for (let r = 0; r < 3; r++) { const n = slope(p), d = clamp(field(...p) / max(n[3], 0.5), -0.02, 0.02); for (let a = 0; a < 3; a++) p[a] -= n[a] * d; }
    const n = slope(p, 0.012);
    const open = clamp(0.5 * field(p[0] + n[0] * 0.035, p[1] + n[1] * 0.035, p[2] + n[2] * 0.035) / 0.035 + 0.5 * field(p[0] + n[0] * 0.12, p[1] + n[1] * 0.12, p[2] + n[2] * 0.12) / 0.12);
    cell[id(i, j, k)] = pos.length / 3;
    pos.push(...p); nor.push(n[0], n[1], n[2]); col.push(...paint(p, [n[0], n[1], n[2]], 1 - open)); uvs.push(...uv(p));
    const [a, b, w] = bones?.(p) ?? [0, 0, 0]; who.push(a, b, 0, 0); share.push(1 - w, w, 0, 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let axis = 0; axis < 3; axis++) {
    const q: [number, number, number] = [i, j, k]; q[axis]++;
    const a = val[id(i, j, k)] < 0, b = val[id(...q)] < 0; if (a === b) continue;
    const u = [0, 0, 0], v = [0, 0, 0]; u[(axis + 1) % 3] = 1; v[(axis + 2) % 3] = 1;
    const c = [cell[id(i, j, k)], cell[id(i - u[0], j - u[1], k - u[2])], cell[id(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2])], cell[id(i - v[0], j - v[1], k - v[2])]];
    if (a) index.push(c[0], c[1], c[2], c[0], c[2], c[3]); else index.push(c[0], c[2], c[1], c[0], c[3], c[2]);
  }
  return shape(pos, nor, uvs, col, index, bones ? who : null, share);
}
function shape(pos: number[], nor: number[] | null, uvs: number[], col: number[], index: number[], who: number[] | null = null, share: number[] = []) {
  const g = new THREE.BufferGeometry(), set = (name: string, list: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  set('position', pos, 3); set('uv', uvs, 2); set('color', col, 3); g.setIndex(index);
  if (nor) set('normal', nor, 3); else g.computeVertexNormals();
  if (who) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(who, 4)); set('skinWeight', share, 4); }
  return g;
}
type Corners = THREE.BufferGeometry['attributes'][string];
/** A ready-made solid given a colour and, when asked, a bone. */
function solid(geometry: THREE.BufferGeometry, color: Colour | ((i: number, at: Corners) => Colour), bone: number | null = null, uv = 1) {
  const g = geometry.index ? geometry : geometry.setIndex([...Array(geometry.attributes.position.count).keys()]), n = g.attributes.position.count, t = g.attributes.uv;
  for (let i = 0; i < n; i++) t.setXY(i, t.getX(i) * uv, t.getY(i) * uv);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => (typeof color === 'function' ? color(i, g.attributes.position) : color)).flat(), 3));
  if (bone !== null) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => [bone, 0, 0, 0]).flat(), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4)); }
  return g;
}

// ------------------------------------------------------------------------------------------------ the shell
const HALF = { x: 1.66, z: 1.66 }, MIDDLE = 1.25, UNIT = 2.2; // half its size; the height it turns about; metres to one unit of the dome's plan
/** The plan is a rounded square, not a circle: `f` is the angle from the head. */
const square = (f: number) => (abs(sin(f)) ** 2.6 + abs(cos(f)) ** 2.6) ** (-1 / 2.6);
/** How far the rim lifts over the neck, the legs and the tail. */
const arch = (f: number) => { const a = abs(atan2(sin(f), cos(f))); return 0.4 * exp(-((a / 0.52) ** 4)) + 0.17 * exp(-(((a - 0.95) / 0.3) ** 2)) + 0.17 * exp(-(((a - 2.25) / 0.32) ** 2)) + 0.12 * exp(-(((PI - a) / 0.3) ** 2)); };
/** The dome under the plates, by a place in the unit disc (b forward). */
function dome(a: number, b: number): V3 {
  const p = min(hypot(a, b), 1.02), f = atan2(a, b), s = p * 86 * PI / 180, r = 0.94 * sin(s) ** 0.95 * mix(1, square(f), p * p);
  return [sin(f) * r * HALF.x, 1.04 + 1.4 * max(cos(s), 0) ** 0.9 + arch(f) * p ** 5, cos(f) * r * HALF.z];
}
const RIM = [[0.925, 1.2], [0.985, 1.13], [1.03, 1.03], [1.035, 0.95], [0.99, 0.885], [0.9, 0.87]];
function rim(f: number, t: number): V3 {
  const s = clamp(t) * (RIM.length - 1), i = min(floor(s), RIM.length - 2), u = s - i, P = (n: number) => RIM[clamp(n, 0, RIM.length - 1)];
  const q = (k: 0 | 1) => { const [p, a, b, c] = [P(i - 1)[k], P(i)[k], P(i + 1)[k], P(i + 2)[k]]; return a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - c + u * (3 * (a - b) + c - p))); };
  const r = q(0) * square(f); return [sin(f) * r * HALF.x, q(1) + arch(f), cos(f) * r * HALF.z];
}
/** The belly, by a place in the unit disc: low in the middle, rising to the sides, less so under the neck. */
const belly = (a: number, b: number): V3 => { const p = hypot(a, b), f = atan2(a, b), s = mix(1, square(f), p); return [a * 1.16 * s, 0.565 + (0.1 + 0.17 * sin(f) ** 2) * p ** 2.4, b * 1.3 * s]; };

/** How thick a plate is at `s`, 0 its middle and 1 its edge: a low crown, the growth rings, a rounded lip. */
const plateHeight = (s: number, tall: number) => tall * ((1 + 0.5 * (1 - s) - 0.15 * smoothstep(0.46, 0.5, s) - 0.15 * smoothstep(0.64, 0.68, s)) * sqrt(max(0, 1 - clamp((s - 0.88) / 0.12) ** 2.2)));
const RINGS = [0.24, 0.45, 0.505, 0.63, 0.685, 0.83, 0.91, 0.955, 0.985, 1];

type Reach = (angle: number) => number;
/** A point `h` over a plate's surface at (u, v). */
type Lay = (u: number, v: number, h: number) => V3;
interface Plate {
  at: (u: number, v: number) => V3; c: V2; reach: Reach; tall: number; tint: Colour; rings?: readonly number[]; around?: number; wide?: number; deep?: number;
  tilt?: V2; seed?: number; moss?: number; warm?: number; from?: V3;
}
/** Plates over a surface: `at(u, v)` gives a point of it, `reach(angle)` how far this plate goes from its middle. */
function plate({ at, c, reach, tall, tint, rings = RINGS, around = 28, wide = 1, deep = 0.045, tilt = [0, 0], seed = 0, moss = 0, warm = 0, from = [0, 1.1, 0] }: Plate): { geometry: THREE.BufferGeometry; lay: Lay } {
  const pos: number[] = [], col: number[] = [], uvs: number[] = [], index: number[] = [], e = 0.004;
  const lay: Lay = (u, v, h) => {
    const p = at(u, v), q = at(u + e, v), r = at(u, v + e), A = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], B = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = hypot(...n) || 1, k = (n[0] * (p[0] - from[0]) + n[1] * (p[1] - from[1]) + n[2] * (p[2] - from[2]) < 0 ? -1 : 1) / l;
    return [p[0] + n[0] * k * h, p[1] + n[1] * k * h, p[2] + n[2] * k * h];
  };
  const put = (s: number, a: number, bottom = false) => {
    const R = reach(a) * (1 - 0.012 * (1 + noise(cos(a) * 3.5 + seed, sin(a) * 3.5, seed))), du = sin(a) * R * s, dv = cos(a) * R * s, u = c[0] + du / wide, v = c[1] + dv, spot = noise(u * 7, v * 7, seed);
    const h = bottom ? -deep : plateHeight(s, tall) * (1 + tilt[0] * du + tilt[1] * dv) + 0.012 * noise(u * 5 + 9, v * 5, seed) * (1 - s * s) - 0.001;
    pos.push(...lay(u, v, h));
    let k = blend(tint, spot > 0 ? PALE : RUST, abs(spot) * 0.4);
    k = blend(k, IVORY, 0.42 * smoothstep(0.8, 0.93, s) * (1 - smoothstep(0.95, 0.99, s))); // worn pale where the lip catches light
    k = times(k, (1 - 0.42 * (smoothstep(0.44, 0.5, s) - smoothstep(0.51, 0.62, s)) - 0.42 * (smoothstep(0.62, 0.68, s) - smoothstep(0.69, 0.79, s))) * (bottom ? 0.2 : 1 - 0.6 * smoothstep(0.965, 1, s)));
    k = blend(k, LICHEN, clamp(moss * (smoothstep(0.72, 1, s) * 0.6 + 0.12) + moss * 1.2 * noise(u * 4, v * 4, 5)) * 0.7);
    if (warm) k = blend(k, AMBER, warm * max(smoothstep(0.75, 1, s) * 0.5, 1 - smoothstep(0.4, 0.72, hypot(u, v)))); // lit by the heart
    col.push(...k); uvs.push((du + seed) * UNIT * 1.7, (dv + seed * 3 + (s > 0.95 ? (s - 0.95) * 2 : 0)) * UNIT * 1.7);
  };
  put(0, 0);
  for (const s of rings) for (let i = 0; i < around; i++) put(s, i / around * TAU);
  for (let i = 0; i < around; i++) put(1, i / around * TAU, true);
  for (let i = 0; i < around; i++) {
    const j = (i + 1) % around; index.push(0, 1 + i, 1 + j);
    for (let r = 0; r < rings.length; r++) { const a = 1 + r * around; index.push(a + i, a + around + i, a + around + j, a + i, a + around + j, a + j); }
  }
  // Wound for a surface whose u, v and outside make a right hand; the belly's is the other.
  const p0 = V().fromArray(pos), n = V().fromArray(pos, 3).sub(p0).cross(V().fromArray(pos, 3 * (1 + floor(around / 4))).sub(p0));
  const out = lay(c[0], c[1], 1); if (n.dot(V(out[0], out[1], out[2]).sub(p0)) < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  return { geometry: shape(pos, null, uvs, col, index), lay };
}
/** How far a cell of a honeycomb reaches: `walls` are [nx, ny, distance]; a soft minimum rounds the corners. */
const reachOf = (walls: readonly V3[], c: V2 | null, disc: number, p = 9): Reach => (a) => {
  const x = sin(a), y = cos(a); let sum = 0;
  for (const [nx, ny, d] of walls) sum += max(0, (x * nx + y * ny) / d) ** p;
  if (c && disc) { const b = c[0] * x + c[1] * y; sum += (1 / (-b + sqrt(max(1e-6, b * b - c[0] * c[0] - c[1] * c[1] + disc * disc)))) ** p; }
  return sum ** (-1 / p);
};
/** The same, looked up: moss and gold ask for it thousands of times. */
const tabled = (reach: Reach, n = 360): Reach => { const list = Float32Array.from({ length: n + 1 }, (_, i) => reach(i / n * TAU)); return (a) => { const f = ((a / TAU % 1) + 1) % 1 * n, i = min(floor(f), n - 1); return mix(list[i], list[i + 1], f - i); }; };
/** The real pattern of a tortoise: five plates down the spine, four each side set in the steps between them. */
const SPINE = [0.79, 0.41, 0, -0.41, -0.79].map((b): V2 => [0, b]), SIDES: V2[] = [[0.5, 0.63], [0.64, 0.21], [0.64, -0.21], [0.5, -0.63]];
const SCUTES = [...SPINE, ...SIDES, ...SIDES.map(([a, b]): V2 => [-a, b])].map((c, i, all) => {
  const walls = all.flatMap((o, j): V3[] => { if (j === i) return []; const dx = o[0] - c[0], dy = o[1] - c[1], l = hypot(dx, dy), part = (i < 5) === (j < 5) ? 0.5 : i < 5 ? 0.46 : 0.54; return [[dx / l, dy / l, l * part - 0.013]]; });
  return { c, reach: tabled(reachOf(walls, c, 0.985)), tall: i < 5 ? 0.105 : 0.095 };
});
/** The height of the plates over the dome at a place, for what lies on them. */
function shellHeight(a: number, b: number) {
  let best = 2, tall = 0.1;
  for (const q of SCUTES) { const dx = a - q.c[0], dy = b - q.c[1], s = hypot(dx, dy) / q.reach(atan2(dx, dy)); if (s < best) { best = s; tall = q.tall; } }
  return best >= 1 ? 0 : plateHeight(best, tall);
}
/** Marks cut into a plate: a dark groove in the stone with a round bead of gold laid in it. Points are the plate's plan. */
function inlay(points: readonly V2[], lay: Lay, lift: number, width: number, color?: Colour) {
  const pos: number[] = [], uvs: number[] = [], col: number[] = [], index: number[] = [], side = color ? [-1, 1] : [-1, 0, 1], high = [-0.4, 1, -0.4], n = points.length, W = side.length, M = floor(n / 2) * W + (color ? 0 : 1); let run = 0;
  points.forEach(([a, b], i) => {
    const p = points[max(0, i - 1)], q = points[min(n - 1, i + 1)], l = hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l, end = sqrt(clamp(min(i, n - 1 - i) / 2.5, 0.15));
    if (i) run += hypot(a - points[i - 1][0], b - points[i - 1][1]) * UNIT;
    side.forEach((s, k) => { const u = a + nx * s * width * end, v = b + ny * s * width * end, r = lay(u, v, shellHeight(u, v) + (color ? 0.007 : 0.013 + lift * high[k])); pos.push(r[0], r[1], r[2]); uvs.push(run, s * width * UNIT); col.push(...(color ?? [1, 1, 1])); });
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < W - 1; k++) { const a = i * W + k, b = a + W; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = shape(pos, null, uvs, col, index), A = V().fromBufferAttribute(g.attributes.normal, M), P = V().fromArray(pos, M * 3).setY(pos[M * 3 + 1] - 0.9);
  if (A.dot(P) < 0) { for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]; g.setIndex(index); g.computeVertexNormals(); }
  return g;
}
const spiral = ([a, b]: V2, size: number, turn: number, from: number) => Array.from({ length: 50 }, (_, i): V2 => { const t = i / 49, r = size * (0.09 + 0.91 * t ** 1.15), f = from + turn * t * TAU * 2.3; return [a + sin(f) * r, b + cos(f) * r]; });
/** The tower's own sign: an hourglass. */
const hourglass = ([a, b]: V2, s: number) => {
  const turn = [[-0.8, 1], [0.8, 1], [0.62, 0.62], [0.1, 0.08], [0.1, -0.08], [0.62, -0.62], [0.8, -1], [-0.8, -1], [-0.62, -0.62], [-0.1, -0.08], [-0.1, 0.08], [-0.62, 0.62], [-0.8, 1]];
  return turn.slice(1).flatMap(([x, y], i) => Array.from({ length: 4 }, (_, k): V2 => [a + mix(turn[i][0], x, k / 4) * s * 0.8, b + mix(turn[i][1], y, k / 4) * s]));
};

function stonework() {
  const rnd = seeded(41), stone: THREE.BufferGeometry[] = [], gold: THREE.BufferGeometry[] = [];
  const groove = times(SEAM, 0.8), carve = (points: readonly V2[], lay: Lay, w = 0.0095) => { stone.push(inlay(points, lay, 0, w * 1.6, groove)); gold.push(inlay(points, lay, 0.017, w)); };
  SCUTES.forEach(({ c, reach, tall }, i) => {
    const tint = times(blend(HONEY, rnd() > 0.5 ? PALE : RUST, rnd() * 0.45), 0.92 + rnd() * 0.16);
    const { geometry, lay } = plate({ at: dome, c, reach, tall, tint, tilt: [rnd() - 0.5, rnd() - 0.5], seed: i + 1, moss: 0.35 + rnd() * 0.5 });
    stone.push(geometry);
    if (i === 2) carve(hourglass(c, 0.115), lay, 0.009);
    else if (i < 5) carve(spiral(c, i === 0 || i === 4 ? 0.085 : 0.125, i % 2 ? 1 : -1, i), lay);
    else if ((i - 5) % 4 === 1 || (i - 5) % 4 === 2) carve(spiral(c, 0.14, i < 9 ? 1 : -1, i < 9 ? 1 : 5), lay, 0.0105);
    else carve(spiral(c, 0.095, i < 9 ? -1 : 1, 2), lay, 0.008);
  });
  const N = 24, half = TAU / N / 2 * 0.78;
  for (let i = 0; i < N; i++) stone.push(plate({
    at: (f, t) => rim(f, t / 0.25), wide: 0.78, c: [(i + 0.5) / N * TAU, 0.125], reach: reachOf([[1, 0, half - 0.009], [-1, 0, half - 0.009], [0, 1, 0.125], [0, -1, 0.125]], null, 0, 7),
    tall: 0.075, tint: times(blend(HONEY, rnd() > 0.4 ? PALE : RUST, rnd() * 0.5), 0.9 + rnd() * 0.16), rings: [0.4, 0.75, 0.9, 0.97, 1], around: 16, seed: i + 30, moss: rnd() * 0.45, tilt: [rnd() * 2 - 1, rnd()],
  }).geometry);
  // What shows between the plates: dome and rim under them, dark, with moss in it.
  stone.push(sheet(40, [0.02, 0.2, 0.36, 0.5, 0.62, 0.74, 0.84, 0.93, 1.02, 2, 2.4, 2.8, 2.98], (f, s) => { const p = s < 1.5 ? dome(sin(f) * s, cos(f) * s) : rim(f, s - 2); return [p[0] * 0.996, p[1] - 0.004, p[2] * 0.996]; }, (p) => blend(SEAM, times(LICHEN, 0.6), clamp(0.55 + noise(p[0] * 2.5, p[1] * 2.5, p[2] * 2.5)))));
  // The belly: pale plates round the heart like the rays of a sun, so the eye goes to the middle.
  const ray = (i: number): V2 => { const f = (i + 0.5) / 10 * TAU; return [sin(f) * 0.7, cos(f) * 0.7]; }, cells = Array.from({ length: 10 }, (_, i) => ray(i));
  cells.forEach((c, i) => {
    const f = (i + 0.5) / 10 * TAU, cut = PI / 10, wall = (a: number): V2 => [cos(a), -sin(a)]; // a wall along the ray at angle a
    const L = wall(f - cut), R = wall(f + cut), off = 0.021;
    const walls: V3[] = [[-L[0], -L[1], 0.7 * sin(cut) - off], [R[0], R[1], 0.7 * sin(cut) - off], [-sin(f), -cos(f), 0.7 - 0.415]];
    stone.push(plate({ at: belly, c, reach: reachOf(walls, c, 0.985, 10), tall: 0.05, tint: times(BELLY, 0.92 + rnd() * 0.12), rings: [0.4, 0.8, 0.91, 0.97, 1], around: 20, seed: i + 60, deep: 0.02, warm: 0.75 }).geometry);
  });
  return { stone: mergeGeometries(stone), gold: mergeGeometries(gold) };
}
/** A round sheet of rings about the y axis: `at(angle, ring)`; `down` turns its face to the ground. */
function sheet(around: number, rings: readonly number[], at: (angle: number, ring: number) => V3, paint: (p: V3, ring: number) => Colour, down = false) {
  const pos: number[] = [], col: number[] = [], uvs: number[] = [], index: number[] = [];
  rings.forEach((s) => { for (let i = 0; i <= around; i++) { const p = at(i / around * TAU, s); pos.push(...p); col.push(...paint(p, s)); uvs.push(p[0] * 1.5, p[2] * 1.5); } });
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < around; i++) { const a = r * (around + 1) + i, b = a + around + 1; if (down) index.push(a, a + 1, b, a + 1, b + 1, b); else index.push(a, b, a + 1, a + 1, b, b + 1); }
  return shape(pos, null, uvs, col, index);
}

type Vec = THREE.Vector3;
/** Moss that has crept over the plates, grass and flowers in it, and a few crystals. */
function garden() {
  const rnd = seeded(7), moss: THREE.BufferGeometry[] = [], leaf: THREE.BufferGeometry[] = [], crystal: THREE.BufferGeometry[] = [], up = V(0, 1, 0);
  const soft = (a: number, b: number) => (shellHeight(a, b) * 2 + shellHeight(a + 0.035, b) + shellHeight(a - 0.035, b) + shellHeight(a, b + 0.035) + shellHeight(a, b - 0.035)) / 6;
  const stand = (a: number, b: number) => { const p = V(...dome(a, b)), n = V(...dome(a + 0.01, b)).sub(p).cross(V(...dome(a, b + 0.01)).sub(p)).normalize(); if (n.y < 0) n.negate(); return { p: p.addScaledVector(n, soft(a, b)), n }; };
  const patch = (a: number, b: number, size: number, seed: number) => {
    const rings = [0.45, 0.85, 1], M = 22, pos: number[] = [], uvs: number[] = [], col: number[] = [], index: number[] = [];
    const put = (s: number, f: number) => {
      const R = size * (1 + 0.55 * noise(cos(f) * 1.7 + seed, sin(f) * 1.7, seed)) * s, u = a + sin(f) * R, v = b + cos(f) * R, q = dome(u, v), n = V(q[0], (q[1] - 0.7) * 1.1, q[2]).normalize();
      const h = soft(u, v) + 0.04 * (1 - s ** 4) + 0.014 * noise(u * 22, v * 22, seed) - 0.03 * smoothstep(0.8, 1, s);
      pos.push(q[0] + n.x * h, q[1] + n.y * h, q[2] + n.z * h); uvs.push(u * UNIT * 2, v * UNIT * 2);
      col.push(...times(blend(C('#9DB267'), C('#E8DC8C'), clamp(0.3 + 0.7 * noise(u * 9, v * 9, 3))), (1.25 - 0.6 * s ** 3) * (1 + 0.25 * noise(u * 18, v * 18, 8))));
    };
    put(0, 0); for (const s of rings) for (let i = 0; i < M; i++) put(s, i / M * TAU);
    for (let i = 0; i < M; i++) { const j = (i + 1) % M; index.push(0, 1 + i, 1 + j); for (let r = 0; r < rings.length - 1; r++) { const k = 1 + r * M; index.push(k + i, k + M + i, k + M + j, k + i, k + M + j, k + j); } }
    moss.push(shape(pos, null, uvs, col, index));
  };
  const blade = (p: Vec, n: Vec, lean: Vec, tall: number, wide: number, color: Colour) => {
    const side = V().crossVectors(n, lean).normalize().multiplyScalar(wide), pos: number[] = [], nor: number[] = [], col: number[] = [];
    for (let k = 0; k < 4; k++) { const s = k / 3, q = p.clone().addScaledVector(n, tall * s).addScaledVector(lean, tall * 0.6 * s * s), w = 1 - s * 0.95; for (const e of [-1, 1]) { pos.push(q.x + side.x * w * e, q.y + side.y * w * e, q.z + side.z * w * e); nor.push(n.x, n.y, n.z); col.push(...times(color, 0.45 + 0.75 * s)); } }
    leaf.push(shape(pos, nor, Array(16).fill(0), col, [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6]));
  };
  const flower = (p: Vec, n: Vec, color: Colour, size: number) => {
    const lean = V(rnd() - 0.5, 0, rnd() - 0.5), tall = 0.05 + rnd() * 0.05; blade(p, n, lean, tall, 0.005, C('#5E8A34'));
    const head = p.clone().addScaledVector(n, tall).addScaledVector(lean, tall * 0.6), face = n.clone().addScaledVector(V(rnd() - 0.5, 0.2, rnd() - 0.5), 0.6).normalize(), q = new THREE.Quaternion().setFromUnitVectors(up, face), spin = rnd() * TAU;
    for (let k = 0; k < 5; k++) { const f = spin + k / 5 * TAU, at = (r: number, a: number, y: number) => V(sin(f + a) * r, y, cos(f + a) * r).applyQuaternion(q).add(head).toArray(); leaf.push(shape([...at(0, 0, 0), ...at(size * 0.75, -0.5, 0.012), ...at(size, 0, 0.006), ...at(size * 0.75, 0.5, 0.012)], Array(4).fill(face.toArray()).flat(), Array(8).fill(0), [...times(color, 0.75), ...color, ...color, ...color], [0, 1, 2, 0, 2, 3])); }
    leaf.push(solid(new THREE.SphereGeometry(size * 0.3, 5, 3).translate(head.x + face.x * 0.008, head.y + face.y * 0.008, head.z + face.z * 0.008), C('#FFC23A')));
  };
  // Along the seams and on the crown: [right, forward, how far it spreads].
  for (const [a, b, s] of [[0.12, 0.23, 0.13], [-0.2, 0.2, 0.15], [-0.31, -0.2, 0.17], [0.08, -0.22, 0.1], [0.32, 0, 0.12], [0.34, 0.42, 0.15], [-0.36, 0.46, 0.12], [0.3, -0.42, 0.17], [-0.05, -0.62, 0.15], [0.02, 0.62, 0.1], [-0.68, 0, 0.13], [0.72, -0.02, 0.12], [-0.62, -0.42, 0.12], [0.66, 0.43, 0.1], [0.42, -0.8, 0.12], [-0.4, -0.82, 0.13]]) patch(a, b, s, moss.length + 1);
  const tufts = [[0.36, 0.42], [0.28, 0.02], [-0.3, -0.22], [-0.24, 0.14], [0.31, -0.44], [-0.38, 0.47], [-0.04, -0.62], [0.05, -0.68], [-0.68, 0.02], [0.72, -0.02], [-0.63, -0.42], [0.42, -0.78], [-0.4, -0.8], [0.66, 0.43], [-0.33, -0.3], [0.3, 0.36]];
  tufts.forEach(([a, b], i) => {
    for (let k = 0; k < 11; k++) { const s = stand(a + (rnd() - 0.5) * 0.07, b + (rnd() - 0.5) * 0.07), f = rnd() * TAU; blade(s.p.addScaledVector(s.n, 0.012), s.n.lerp(up, 0.45).normalize(), V(sin(f), -0.2, cos(f)), 0.08 + rnd() * 0.11, 0.009 + rnd() * 0.005, blend(C('#6FA83A'), C('#C6DC62'), rnd())); }
    for (let k = 0; k < 3; k++) { const s = stand(a + (rnd() - 0.5) * 0.17, b + (rnd() - 0.5) * 0.17); flower(s.p.addScaledVector(s.n, 0.02), s.n.lerp(up, 0.3).normalize(), i % 3 === 0 ? C('#F6B8D0') : i % 3 === 1 ? C('#FFFDF2') : C('#9CC4FF'), 0.026 + rnd() * 0.012); }
  });
  for (const [a, b, size] of [[-0.18, -0.6, 1], [0.21, 0.6, 0.72], [0.2, -0.86, 0.85]]) for (let k = 0; k < 5; k++) {
    const s = stand(a + (rnd() - 0.5) * 0.09, b + (rnd() - 0.5) * 0.09), h = size * (k ? 0.1 + rnd() * 0.1 : 0.27), r = h * (0.17 + rnd() * 0.06), lean = s.n.clone().add(V((rnd() - 0.5) * 0.9, 0.35, (rnd() - 0.5) * 0.9)).normalize();
    const g = mergeGeometries([new THREE.CylinderGeometry(r, r * 0.8, h, 6, 1, true).translate(0, h / 2, 0), new THREE.ConeGeometry(r, r * 1.7, 6, 1, true).translate(0, h + r * 0.85, 0)]).toNonIndexed();
    g.computeVertexNormals(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, lean)).translate(...s.p.addScaledVector(lean, -0.03).toArray());
    crystal.push(solid(g, C(k % 2 ? '#8FE3F2' : '#BFF1F7')));
  }
  return { moss: mergeGeometries(moss), leaf: mergeGeometries(leaf), crystal: mergeGeometries(crystal) };
}

// ------------------------------------------------------------------------------------------------ the body
const NECK: V3 = [0, 1.0, 0.95], BEND: V3 = [0, 1.02, 1.38], HEAD: V3 = [0, 1.38, 1.84], JAW: V3 = [0, -0.06, 0.12], TAIL: V3 = [0, 0.98, -1.5];
const EYE: V3 = [0.215, 0.075, 0.345], GAZE = V(0.66, 0.06, 0.75).normalize(), EYE_SIZE = 0.09;
const LEGS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, front]) => ({ side, front, hip: V(side * 0.84, 1.1, front * 0.95), knee: V(side * 1.12, 0.67, front > 0 ? 0.92 : -0.88), ankle: V(side * 1.1, 0.2, front * 1.05), pole: V(side, 0, front > 0 ? -0.35 : 0.45) }));
const BONE = { root: 0, neck: 1, bend: 2, head: 3, jaw: 4, lid: 5, tail: 7, leg: 8 };

/** The mouth: low in the middle, up at the corners (it smiles a little), hooked down at the beak. */
const mouthLine = (z: number) => -0.135 + 0.9 * (z - 0.42) ** 2 - max(0, z - 0.55) * 0.95 - max(0, 0.15 - z) * 7;
function skull(x: number, y: number, z: number, jaw: boolean) {
  const a = abs(x);
  let d = egg(x, y - 0.03, z - 0.17, 0.3, 0.235, 0.33);
  d = smin(d, egg(a - 0.17, y + 0.075, z - 0.12, 0.16, 0.16, 0.24), 0.09);
  d = smin(d, rod(x, y, z, [0, 0.01, 0.3], [0, -0.05, jaw ? 0.49 : 0.56], 0.22, 0.135), 0.1);
  if (!jaw) d = smin(d, rod(x, y, z, [0, -0.06, 0.6], [0, -0.17, 0.66], 0.1, 0.035), 0.06);
  d = smin(d, egg(a - 0.17, y - 0.165, z - 0.3, 0.13, 0.085, 0.16), 0.06);
  if (!jaw) { d = smax(d, -ball(a - EYE[0] - 0.02, y - EYE[1], z - EYE[2] - 0.02, 0.098), 0.035); d = smin(d, egg(a - 0.255, y + 0.02, z - 0.37, 0.05, 0.03, 0.085), 0.045); }
  return d;
}
/** Over 0 where the horn of the beak is: a band along the jaws, higher at the front. */
const beakLine = (y: number, z: number) => min(z - 0.26, 0.16 * z - 0.175 - y + 0.55 * max(0, z - 0.52), y - mouthLine(min(z, 0.58)) + 0.085);
function headField(x: number, y: number, z: number) {
  const hx = x, hy = y - HEAD[1], hz = z - HEAD[2];
  let d = rod(x, y, z, [0, 0.98, 0.8], [0, 1.0, 1.38], 0.36, 0.3);
  d = smin(d, rod(x, y, z, [0, 1.0, 1.34], [0, 1.35, 1.86], 0.3, 0.235), 0.12);
  const fold = (z - 0.35 * (y - 1.1)) * 26 + noise(x * 4, y * 4, z * 4) * 1.2; // the loose skin of an old neck, in rounded folds
  d -= 0.02 * abs(sin(fold * 0.5)) ** 0.7 * smoothstep(0.9, 1.1, z) * (1 - smoothstep(1.72, 1.98, z));
  if (hz > -0.5) {
    let s = skull(hx, hy, hz, false) - 0.012 * smoothstep(-0.012, 0.012, beakLine(hy, hz));
    s = smax(s, mouthLine(hz) + 0.002 - hy, 0.03);
    d = smin(d, s, 0.11 * (1 - smoothstep(0.05, 0.25, hz)) + 0.001);
  }
  return d - 0.004 * noise(x * 9, y * 9, z * 9);
}
const jawField: Field = (x, y, z) => { const hx = x, hy = y - HEAD[1], hz = z - HEAD[2]; return smax(smax(skull(hx * 1.03, hy, hz, true) + 0.004, hy - mouthLine(min(hz, 0.56)) + 0.002, 0.03), 0.08 - hz, 0.04); };
type Toe = readonly [x: number, y: number, z: number, turn: number];
/** One leg, standing, on the +x side; `front` 1 or -1. */
function legField(front: number): { field: Field; toes: Toe[] } {
  const L = LEGS[front > 0 ? 0 : 2], h: V3 = L.hip.toArray(), k: V3 = L.knee.toArray(), a: V3 = L.ankle.toArray(), out = front > 0 ? 0.35 : 0.6;
  const toes = [-1.05, -0.52, 0, 0.52, 1.05].slice(0, front > 0 ? 5 : 4).map((t): Toe => { const f = t + out + (front > 0 ? 0 : 0.26); return [a[0] + sin(f) * 0.225, 0.075, a[2] + cos(f) * 0.225, f]; });
  const field: Field = (x, y, z) => {
    let d = smin(rod(x, y, z, h, k, 0.33, 0.275), rod(x, y, z, k, a, 0.275, 0.235), 0.1);
    d = smin(d, egg(x - a[0] - 0.02, y - 0.1, z - a[2] - 0.02, 0.3, 0.17, 0.3), 0.12);
    for (const t of toes) d = smin(d, ball(x - t[0], y - t[1], z - t[2], 0.085), 0.05);
    d -= 0.017 * abs(sin((y + 0.12 * sin(atan2(x - a[0], z - a[2]) * 2) + noise(x * 3, y * 3, z * 3) * 0.05) * 21)) ** 0.7 * smoothstep(0.2, 0.32, y) * (1 - smoothstep(0.85, 1, y));
    return smax(d, -y, 0.05) - 0.005 * noise(x * 8, y * 8, z * 8);
  };
  return { field, toes };
}
const hide: Paint = (p, n, hollow) => {
  let k = blend(UMBER, SAND, clamp(0.45 + 0.55 * noise(p[0] * 5, p[1] * 5, p[2] * 5) + 0.25 * noise(p[0] * 17, p[1] * 17, p[2] * 17) - 0.25 * n[1]));
  k = blend(k, CREASE, clamp(hollow * 1.5 - 0.05)); return times(k, 0.9 + 0.2 * noise(p[0] * 30, p[1] * 30, p[2] * 30));
};
const headPaint = (p: V3, n: V3, hollow: number, jaw = false) => {
  const y = p[1] - HEAD[1], z = p[2] - HEAD[2], beak = z > 0 ? smoothstep(-0.014, 0.014, beakLine(y, z)) : 0;
  const horn = times(blend(HORN, HORN_DARK, clamp(0.62 - (z - 0.45) * 1.9 + 0.5 * noise(p[0] * 26, y * 3, z * 12) + 0.45 * smoothstep(-0.12, -0.2, y))), 1 - 0.7 * hollow);
  const inside = z > 0.05 && abs(y - mouthLine(z)) < 0.05 ? smoothstep(0.012, 0.04, -skull(jaw ? p[0] * 1.03 : p[0], y, z, jaw)) : 0; // past the lips
  return blend(blend(times(hide(p, n, hollow), z > -0.1 ? 1.08 : 1), horn, beak), times(MOUTH, 0.4), inside);
};
const share = (a: number, b: number, lo: number, hi: number, v: number): Share => [a, b, smoothstep(lo, hi, v)];
const neckBones = (p: V3) => (p[2] < 1.17 ? share(BONE.root, BONE.neck, 0.82, 1.17, p[2]) : p[2] < 1.62 ? share(BONE.neck, BONE.bend, 1.2, 1.6, p[2]) : share(BONE.bend, BONE.head, 1.64, 1.98, p[2]));
const legBones = (i: number) => (p: V3) => { const b = BONE.leg + i * 3; return p[1] < 0.32 ? share(b + 2, b + 1, 0.1, 0.32, p[1]) : share(b + 1, b, 0.48, 0.86, p[1]); };

function skin() {
  const parts: THREE.BufferGeometry[] = [], tip = [0, HEAD[1] - 0.05, HEAD[2] + 0.62], headUv = (p: V3): V2 => { const z = p[2] - HEAD[2], bare = z > 0 ? 1 - smoothstep(-0.08, 0, beakLine(p[1] - HEAD[1], z)) : 1; return [abs(atan2(p[0], p[1] - mix(1, 1.36, smoothstep(1.2, 1.9, p[2])))) * 0.3 * bare, hypot(p[0] - tip[0], p[1] - tip[1], p[2] - tip[2]) * bare]; };
  parts.push(sculpt(headField, [lines(-0.45, 0.45, 0.044), [...lines(0.55, 1.12, 0.055).slice(0, -1), ...lines(1.12, 1.22, 0.034).slice(0, -1), ...lines(1.22, 1.32, 0.025).slice(0, -1), ...lines(1.32, 1.75, 0.043)], [...lines(0.72, 1.08, 0.09).slice(0, -1), ...lines(1.08, 1.9, 0.052).slice(0, -1), ...lines(1.9, 2.64, 0.037)]], headPaint, headUv, neckBones));
  parts.push(sculpt(jawField, [lines(-0.36, 0.36, 0.048), [...lines(1.0, 1.2, 0.05).slice(0, -1), ...lines(1.2, 1.38, 0.026)], lines(1.84, 2.56, 0.048)], (p, n, hollow) => headPaint(p, n, hollow, true), headUv, () => [BONE.jaw, 0, 0]));
  parts.push(sculpt((x, y, z) => rod(x, y, z, [0, 0.98, -1.35], [0, 0.72, -1.95], 0.2, 0.035) - 0.012 * abs(sin(z * 30)), [lines(-0.26, 0.26, 0.065), lines(0.62, 1.24, 0.065), lines(-2.05, -1.1, 0.065)], hide, (p) => [abs(atan2(p[0], p[1] - 0.9)) * 0.2, p[2]], (p) => share(BONE.tail, BONE.root, -1.62, -1.4, p[2])));
  for (const front of [1, -1]) {
    const { field, toes } = legField(front), [i, j] = front > 0 ? [0, 1] : [2, 3], zs: V2 = front > 0 ? [0.5, 1.5] : [-1.5, -0.45], a = LEGS[i].ankle, extras: THREE.BufferGeometry[] = [];
    const leg = sculpt(field, [lines(0.42, 1.52, 0.08), [...lines(-0.12, 0.2, 0.06).slice(0, -1), ...lines(0.2, 1.1, 0.056).slice(0, -1), ...lines(1.1, 1.54, 0.11)], lines(...zs, 0.08)], hide, (p) => [abs(atan2(p[0] - a.x, p[2] - a.z)) * 0.28, p[1]], legBones(i));
    for (const [x, , z, f] of toes) extras.push(solid(new THREE.SphereGeometry(1, 7, 5).scale(0.062, 0.066, 0.1).rotateX(0.35).rotateY(f).translate(x + sin(f) * 0.07, 0.058, z + cos(f) * 0.07), (n, p) => times(blend(HORN_DARK, HORN, clamp((hypot(p.getX(n) - a.x, p.getZ(n) - a.z) - 0.27) * 9)), 1), BONE.leg + i * 3 + 2, 0.2));
    // Hard scales down the front of the shin, as old tortoises have.
    for (let k = 0; k < (front > 0 ? 7 : 4); k++) { const y = [0.31, 0.36, 0.33, 0.46, 0.5, 0.6, 0.63][k], f = [-0.35, 0.3, 0.95, 0, 0.62, -0.25, 0.4][k], r = 0.25 + (y - 0.2) * 0.07, big = 0.8 + 0.4 * abs(at3(k, front, 5)); extras.push(solid(new THREE.SphereGeometry(1, 7, 4).scale(0.07 * big, 0.062 * big, 0.05).rotateX(0.25).rotateY(f).translate(a.x + 0.01 + sin(f) * r, y, mix(a.z, LEGS[i].knee.z, (y - 0.2) / 0.47) + cos(f) * r), (n, p) => blend(CREASE, SAND, clamp(0.62 + (p.getY(n) - y) * 7)), BONE.leg + i * 3 + 1, 0.4)); }
    const whole = mergeGeometries([leg, ...extras]), other = whole.clone();
    parts.push(whole);
    for (const name of ['position', 'normal']) { const at = other.attributes[name]; for (let n = 0; n < at.count; n++) at.setX(n, -at.getX(n)); }
    const ix = other.index!.array; for (let n = 0; n < ix.length; n += 3) [ix[n + 1], ix[n + 2]] = [ix[n + 2], ix[n + 1]];
    const who = other.attributes.skinIndex.array; for (let n = 0; n < who.length; n++) if (who[n] >= BONE.leg) who[n] += (j - i) * 3;
    parts.push(other);
  }
  // Under the rim, between plates and belly: skin folded back into dark pockets that head and legs draw into.
  const pocket = (f: number) => { const a = abs(atan2(sin(f), cos(f))), n = (m: number, w: number, d: number) => d * exp(-(((a - m) / w) ** 4)); return n(0, 0.4, 0.62) + n(0.82, 0.3, 0.4) + n(2.32, 0.3, 0.4) + n(PI, 0.25, 0.2); };
  parts.push(withBone(sheet(56, [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], (f, s) => {
    const o = rim(f, 0.98), b = belly(sin(f) * 0.97, cos(f) * 0.97), deep = 1 - pocket(f) * sin(s * PI) ** 0.6;
    return [mix(o[0], b[0], s) * deep, mix(o[1], b[1] + 0.012, s) + (1 - deep) * 0.12 * sin(s * TAU), mix(o[2], b[2], s) * deep];
  }, (p, s) => times(blend(UMBER, CREASE, 0.5), (0.85 - 0.75 * sin(s * PI) ** 0.6) * (1 + 0.2 * noise(p[0] * 6, p[1] * 6, p[2] * 6)))), BONE.root));
  let nose = 2.7; while (headField(0.055, HEAD[1] + 0.02, nose) > 0) nose -= 0.004;
  const lidTurn = new THREE.Quaternion();
  for (const side of [1, -1]) {
    const gaze = V(GAZE.x * side, GAZE.y, GAZE.z); lidTurn.setFromUnitVectors(V(0, 0, 1), gaze);
    const at = V(EYE[0] * side, EYE[1], EYE[2]).add(V(...HEAD));
    parts.push(solid(new THREE.SphereGeometry(EYE_SIZE * 1.1, 14, 7, 0, TAU, 0, PI * 0.5).applyQuaternion(lidTurn).translate(...at.toArray()), (n) => (n >= 15 * 7 ? times(CREASE, 0.5) : blend(UMBER, SAND, 0.4 + 0.12 * sin(floor(n / 15) * 2.4))), BONE.lid + (side > 0 ? 0 : 1), 0.15));
    parts.push(solid(new THREE.SphereGeometry(1, 7, 5).scale(0.021, 0.014, 0.016).rotateZ(side * -0.4).translate(side * 0.055, HEAD[1] + 0.02, nose - 0.003), times(CREASE, 0.25), BONE.head, 0.1));
  }
  return mergeGeometries(parts);
}
function withBone(g: THREE.BufferGeometry, bone: number) { const n = g.attributes.position.count; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => [bone, 0, 0, 0]).flat(), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4)); return g; }

/** The heavy stone brow and the scales on its head, in the head's own frame: plates again, over the top of the skull. */
function brow() {
  const cap = (lift: number) => (u: number, z: number): V3 => { const k = smoothstep(0.28, 0.64, z), x = sin(u) * mix(0.33, 0.17, k); return [x, mix(0.01, -0.02, k) + cos(u) * mix(0.255, 0.13, k) + lift * (abs(x) - 0.12), z + 0.1 * lift * (0.2 - abs(x))]; };
  const stones = [[0, 0.47, 0.075, 0.12, 0, 0, 0.065]], pairs = [[0.7, 0.385, 0.2, 0.12, 0.34, 0.46, 0.08], [0.35, 0.13, 0.105, 0.12, 0, 0, 0.055], [1.13, 0.1, 0.1, 0.14, 0, 0, 0.06], [0.42, -0.12, 0.12, 0.11, 0, 0, 0.05]];
  for (const [u, z, a, b, turn, lift, tall] of pairs) stones.push([u, z, a, b, turn, lift, tall], [-u, z, a, b, -turn, lift, tall]);
  return mergeGeometries(stones.map(([u, z, a, b, turn, lift, tall], i) => { const c = cos(turn), s = sin(turn); return plate({ at: cap(lift), c: [u, z], wide: 0.33, reach: reachOf([[c, s, a], [-c, -s, a], [-s, c, b], [s, -c, b]], null, 0, 6), tall, deep: 0.1, around: 20, rings: [0.45, 0.8, 0.92, 0.98, 1], seed: i + 80, moss: i > 4 ? 0.4 : 0.1, from: [0, -0.3, 0.1], tint: blend(HONEY, i % 2 ? PALE : RUST, 0.25) }).geometry; }));
}

/** A little picture made from a function of x, y in -1..1. */
function dots(size: number, color: (x: number, y: number) => Colour) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const c = color((i + 0.5) / size * 2 - 1, (j + 0.5) / size * 2 - 1); for (let k = 0; k < 3; k++) data[(j * size + i) * 4 + k] = clamp(c[k]) * 255; data[(j * size + i) * 4 + 3] = 255; }
  return data;
}
function pictureOf(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
/** Leather: a honeycomb of small scales as a normal map that repeats. */
const LEATHER = 256;
function scales() {
  const N = 9, S = LEATHER, high = new Float32Array(S * S), spot = (i: number, j: number) => { const a = ((i % N) + N) % N, b = ((j % N) + N) % N; return [i + 0.5 + 0.33 * at3(a, b, 3), j + 0.5 + 0.33 * at3(a, b, 9)]; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * N, v = y / S * N; let one = 9, two = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = spot(floor(u) + i, floor(v) + j), d = hypot(p[0] - u, p[1] - v); if (d < one) { two = one; one = d; } else if (d < two) two = d; } high[y * S + x] = smoothstep(0, 0.4, two - one) + 0.1 * at3(x, y, 1); }
  const at = (x: number, y: number) => high[((y + S) % S) * S + ((x + S) % S)];
  return dots(S, (a, b) => { const x = Math.round((a + 1) / 2 * S - 0.5), y = Math.round((b + 1) / 2 * S - 0.5), dx = (at(x - 1, y) - at(x + 1, y)) * 2.2, dy = (at(x, y - 1) - at(x, y + 1)) * 2.2, l = hypot(dx, dy, 1); return [dx / l / 2 + 0.5, dy / l / 2 + 0.5, 0.5 / l + 0.5]; });
}

/** Its heart, amber with cracks of light, and its eye: little pictures, painted where its shapes are made. */
const EMBLEM = 128;
const amber = (r: number) => blend(blend([1, 0.97, 0.7], [1, 0.8, 0.27], smoothstep(0, 0.65, r)), [1, 0.55, 0.08], smoothstep(0.6, 1, r));
const heart = () => dots(EMBLEM, (x, y) => { const f = atan2(x, y), r = hypot(x, y); return times(amber(clamp(r + 0.07 * noise(x * 4, y * 4, 2) + 0.03 * sin(f * 9 + 6 * r))), 1 - 0.16 * clamp(abs(noise(x * 5, y * 5, 7)) < 0.09 ? 1 - abs(noise(x * 5, y * 5, 7)) / 0.09 : 0) * smoothstep(0.25, 0.6, r)); });
const eye = () => dots(EMBLEM, (x, y) => { const r = hypot(x, y) / 0.86, slit = hypot(x / 0.23, y / 0.34); if (hypot(x + 0.24, y - 0.3) < 0.13) return [1, 0.98, 0.9]; return times(blend([1, 0.8, 0.28], [0.9, 0.36, 0.03], smoothstep(0.35, 0.85, r)), smoothstep(0.9, 1.12, slit) * (1 - 0.92 * smoothstep(0.84, 0.98, r)) * (0.9 + 0.1 * sin(atan2(x, y) * 26))); });

// ------------------------------------------------------------------------------------------------ alive
const STRIDE = 0.95, PLANTED = 0.72; // metres a leg covers from step to step; the share of it a foot is on the ground
const SOLE = Array.from({ length: 6 }, (_, i) => V(sin(i / 6 * TAU) * 0.27, -0.2, cos(i / 6 * TAU) * 0.29));

export interface TortoisePose {
  t?: number; dt?: number; speed?: number; gait?: number; side?: number;
  windup?: number; strike?: number; asleep?: number; hurt?: number; over?: number; rise?: number; dead?: number;
}
export interface Tortoise { group: THREE.Group; pose: (p: TortoisePose) => void; shade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; head: THREE.Object3D; heart: THREE.Object3D }
const TURNS = 180;
/** Its shapes, and `low`: how low the shell reaches under its middle at each angle of roll, so it always rests on the
 *  ground and never in it. */
export function tortoiseClay() {
  const { stone, gold } = stonework(), { moss, leaf, crystal } = garden(), low = new Float32Array(TURNS + 1), spots = stone.attributes.position;
  for (let k = 0; k <= TURNS; k++) { const a = k / TURNS * TAU, s = sin(a), c = cos(a); let m = 0; for (let i = 0; i < spots.count; i += 2) m = min(m, spots.getX(i) * s + (spots.getY(i) - MIDDLE) * c); low[k] = m; }
  const seams = sheet(40, [0.3, 0.5, 0.7, 0.85, 1.03], (f, s) => { const p = belly(sin(f) * s, cos(f) * s); return [p[0], p[1] + 0.012, p[2]]; }, () => [1, 1, 1], true);
  return { stone: clayOf(stone), gold: clayOf(gold), moss: clayOf(moss), leaf: clayOf(leaf), crystal: clayOf(crystal), seams: clayOf(seams), hide: clayOf(skin()), brows: clayOf(brow()), leather: scales(), heart: heart(), eye: eye(), low };
}
/** The keeper. `pose(p)` takes { t, dt, speed, gait } and, each 0..1, { windup, strike, asleep, hurt, over, rise, dead };
 *  `side` (1 or -1, 1 if left out) says which way it falls over. `head` and `heart` move with the body: their world places
 *  are where it bites from and where it is hit; `shade` lies on the floor under it, for the scene to stand there. */
export function buildTortoise(made = tortoiseClay()): Tortoise {
  const own = (name: SurfaceName, more: { roughness?: number } = {}) => { const m = surface(name, { vertexColors: true }).clone(); m.color.set('#FFFFFF'); return Object.assign(m, more); };
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const heartMap = pictureOf(made.heart, EMBLEM, true), eyeMap = pictureOf(made.eye, EMBLEM, true);
  const glow = (more: THREE.MeshStandardMaterialParameters) => std({ color: '#3A1604', roughness: 0.42, emissive: '#FFFFFF', ...more });
  const leather = pictureOf(made.leather, LEATHER, false); leather.repeat.set(2.4, 2.4);
  const mats = {
    stone: own('rock', { roughness: 0.86 }), gold: Object.assign(surface('gold').clone(), { metalness: 0.92, roughness: 0.3 }), moss: own('grass'),
    leaf: std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), crystal: std({ vertexColors: true, roughness: 0.12, metalness: 0.1, emissive: '#2FA6C4', emissiveIntensity: 0.35, flatShading: true }),
    skin: std({ vertexColors: true, roughness: 0.78, normalMap: leather }),
    seam: glow({ emissive: '#FFB338' }), heart: glow({ emissiveMap: heartMap }), eye: glow({ color: '#2A1206', roughness: 0.12, emissiveMap: eyeMap }),
  };
  mats.gold.color.set('#FFDF95'); mats.stone.normalScale.set(0.9, 0.9); mats.skin.normalScale.set(0.55, 0.55);

  const group = new THREE.Group(), turn = new THREE.Group(), body = new THREE.Group(); group.name = 'slabback';
  group.add(turn); turn.add(body); body.position.y = -MIDDLE;
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = body, cast = true) => { const m = new THREE.Mesh(geometry, material); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const { stone, gold, moss, leaf, crystal, seams, hide, brows } = Object.fromEntries((['stone', 'gold', 'moss', 'leaf', 'crystal', 'seams', 'hide', 'brows'] as const).map((k) => [k, shaped(made[k])]));
  mesh(stone, mats.stone); mesh(gold, mats.gold, body, false); mesh(moss, mats.moss, body, false); mesh(crystal, mats.crystal);
  const plants = mesh(leaf, mats.leaf, body, false); // shrinks into the shell when the shell is what it stands on
  mesh(seams, mats.seam, body, false);
  const heartShape = new THREE.SphereGeometry(1, 26, 7, 0, TAU, 0, PI / 2).rotateX(PI), flat = heartShape.attributes;
  for (let i = 0; i < flat.uv.count; i++) flat.uv.setXY(i, flat.position.getX(i) / 2 + 0.5, flat.position.getZ(i) / 2 + 0.5);
  const heart = mesh(heartShape, mats.heart, body, false); heart.position.set(0, 0.57, 0);

  // The skeleton hangs in the body's frame.
  const bones = Array.from({ length: BONE.leg + 12 }, () => new THREE.Bone()), rest: Vec[] = [];
  const hang = (i: number, parent: number, at: V3, from: V3 = [0, 0, 0]) => { bones[parent].add(bones[i]); rest[i] = V(at[0] - from[0], at[1] - from[1], at[2] - from[2]); bones[i].position.copy(rest[i]); };
  hang(BONE.neck, 0, NECK); hang(BONE.bend, BONE.neck, BEND, NECK); hang(BONE.head, BONE.bend, HEAD, BEND); hang(BONE.jaw, BONE.head, JAW); hang(BONE.tail, 0, TAIL);
  const lids = [1, -1].map((side, i) => { hang(BONE.lid + i, BONE.head, [EYE[0] * side, EYE[1], EYE[2]]); const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(GAZE.x * side, GAZE.y, GAZE.z)); return { bone: bones[BONE.lid + i], q, back: q.clone().invert(), side }; });
  const legs = LEGS.map((L, i) => {
    const b = BONE.leg + i * 3; hang(b, 0, L.hip.toArray()); hang(b + 1, b, L.knee.toArray(), L.hip.toArray()); hang(b + 2, b + 1, L.ankle.toArray(), L.knee.toArray());
    return { ...L, hipBone: bones[b], kneeBone: bones[b + 1], footBone: bones[b + 2], l1: L.hip.distanceTo(L.knee), l2: L.knee.distanceTo(L.ankle), d1: L.knee.clone().sub(L.hip).normalize(), d2: L.ankle.clone().sub(L.knee).normalize(), phase: [0.25, 0.75, 0, 0.5][i], tread: i % 2 ? 1 : 0, at: V(), q: new THREE.Quaternion(), size: 1 };
  });
  const hidden = new THREE.SkinnedMesh(hide, mats.skin); hidden.castShadow = hidden.receiveShadow = true;
  hidden.frustumCulled = false; // its bones carry it well outside the box it was made in
  body.add(bones[0], hidden); hidden.updateMatrixWorld(true); bones[0].updateMatrixWorld(true); hidden.bind(new THREE.Skeleton(bones), hidden.matrixWorld);
  mesh(brows, mats.stone, bones[BONE.head]);
  mesh(mergeGeometries(lids.map(({ q, side }) => { const g = new THREE.SphereGeometry(EYE_SIZE, 16, 9), { position, uv } = g.attributes; for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getZ(i) > 0 ? position.getX(i) / EYE_SIZE / 2 + 0.5 : 0.98, position.getY(i) / EYE_SIZE / 2 + 0.5); return g.applyQuaternion(q).translate(EYE[0] * side, EYE[1], EYE[2]); })), mats.eye, bones[BONE.head], false);

  const { low } = made;
  const lowest = (a: number) => { const f = ((a / TAU % 1) + 1) % 1 * TURNS, i = floor(f); return mix(low[i], low[min(TURNS, i + 1)], f - i); };

  const v = V(), w = V(), hip = V(), knee = V(), aim = V(), lean = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), flatFoot = new THREE.Quaternion(), e = new THREE.Euler(), back = new THREE.Quaternion(), grey = new THREE.Color('#8D9096'), white = new THREE.Color('#FFFFFF'), goldTint = mats.gold.color.clone();
  let walk = 0;

  /** Bends a leg so its ankle comes to L.at (or as near as it is long). */
  const bend = (L: (typeof legs)[number], tuck: number) => {
    const l1 = L.l1 * L.size, l2 = L.l2 * L.size; hip.copy(L.hip); hip.x -= L.side * 0.1 * tuck; hip.z -= L.front * 0.12 * tuck;
    aim.copy(L.at).sub(hip); const d = clamp(aim.length(), abs(l1 - l2) + 0.02, (l1 + l2) * 0.998); aim.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = sqrt(max(0, l1 * l1 - a * a));
    lean.copy(L.pole).addScaledVector(aim, -L.pole.dot(aim)).normalize(); knee.copy(hip).addScaledVector(aim, a).addScaledVector(lean, out); L.at.copy(hip).addScaledVector(aim, d);
    q1.setFromUnitVectors(L.d1, v.copy(knee).sub(hip).normalize()); q2.setFromUnitVectors(L.d2, v.copy(L.at).sub(knee).normalize());
    L.hipBone.position.copy(hip); L.hipBone.quaternion.copy(q1); L.hipBone.scale.setScalar(L.size); L.kneeBone.quaternion.copy(q1.invert()).multiply(q2); L.footBone.quaternion.copy(q2.invert()).multiply(L.q);
  };

  function pose(p: TortoisePose) {
    const t = p.t ?? 0, sleep = smooth(p.asleep ?? 0), dead = smooth(p.dead ?? 0), still = 1 - dead, hurt = smooth(p.hurt ?? 0), lunge = smooth(p.strike ?? 0), wind = smooth(p.windup ?? 0) * (1 - lunge), fallen = smooth(p.over ?? 0), r = clamp(p.rise ?? 0);
    walk += (smoothstep(0.03, 0.4, abs(p.speed ?? 0)) * (1 - sleep) * still - walk) * (1 - exp(-(p.dt ?? 0) * 7));
    const cycle = (p.gait ?? 0) / STRIDE, breath = sin(t * mix(1.7, 0.8, sleep)) * still;
    // Over: it lies a little to one side, so its belly shows, and rocks. Rise: two hard rocks, then all the way over.
    const heave = sin(r * TAU * 2.4) * smoothstep(0, 0.2, r) * (1 - smoothstep(0.42, 0.66, r)) * 0.36, up = smoothstep(0.38, 0.88, r), thump = sin(PI * clamp((r - 0.84) / 0.16));
    const roll = (p.side ?? 1) * fallen * ((PI * 0.955 + (sin(t * 1.3) * 0.13 + sin(t * 2.17) * 0.04) * still * (1 - smoothstep(0, 0.2, r)) + heave) * (1 - up)), upside = 0.5 - 0.5 * cos(roll), free = smoothstep(0.03, 0.4, upside);
    const settle = thump * fallen, shiver = hurt * sin(t * 47) * 0.012;
    const pitch = -0.3 * wind + 0.1 * lunge - 0.05 * hurt * (1 - upside) + 0.012 * walk * sin(cycle * TAU * 2) + 0.03 * settle + 0.06 * sleep * (1 - upside), sway = walk * 0.035 * sin(cycle * TAU) + shiver, yaw = walk * 0.03 * cos(cycle * TAU) + hurt * 0.05 * still;
    const dip = 0.045 * walk + 0.53 * sleep * (1 - upside) + 0.05 * wind + 0.1 * lunge + 0.06 * hurt + 0.3 * dead * (1 - sleep) + 0.12 * settle - 0.012 * breath * (1 - sleep);
    turn.quaternion.setFromEuler(e.set(pitch, yaw, roll + sway, 'ZYX')); back.copy(turn.quaternion).invert();
    const tall = MIDDLE * cos(pitch) + sin(-pitch) * 1.0 * wind - dip, cz = -0.38 * wind + 0.42 * lunge - 0.1 * hurt;
    let floorAt = lowest(roll + sway);
    for (const L of legs) {
      const f = (((cycle + L.phase) % 1) + 1) % 1, swing = clamp((f - PLANTED) / (1 - PLANTED)), on = f < PLANTED;
      const along = (on ? PLANTED / 2 - f : -PLANTED / 2 + smooth(swing) * PLANTED) * STRIDE * walk, lift = (on ? 0 : sin(swing * PI) * 0.13) * walk, fore = L.front > 0 ? 1 : 0;
      const paw = fore * wind * (L.tread ? 0.62 : 0.4);
      v.set(L.side * (L.side * L.ankle.x + 0.1 * dead * (1 - sleep) - 0.3 * sleep), 0.2 + lift + paw, L.ankle.z * (1 - 0.27 * sleep) + L.front * 0.1 * dead * (1 - sleep) + along + fore * (0.1 * wind + 0.2 * lunge));
      v.y -= tall; v.z -= cz; v.applyQuaternion(back); v.y += MIDDLE;
      // Off its feet: the legs paddle at the air, each in its own time.
      const beat = t * 4.6 + L.phase * TAU, kick = still * (1 - 0.6 * hurt), limp = dead;
      w.set(L.side * (1.3 + 0.1 * sin(beat) * kick + 0.14 * limp - 0.22 * hurt), 0.3 + 0.13 * sin(beat * 1.03 + 1) * kick + 0.36 * limp + 0.25 * hurt, L.front * (1.3 - 0.2 * hurt) + 0.2 * cos(beat) * kick);
      L.size = 1 - 0.2 * sleep; L.at.lerpVectors(v, w, free);
      flatFoot.setFromEuler(e.set(0.5 * sin(swing * PI) * walk + 0.55 * paw, 0, 0, 'XYZ')).premultiply(back);
      q3.setFromEuler(e.set(-L.front * (0.35 + 0.25 * sin(beat + 0.8) * kick), 0, L.side * (0.55 + 0.2 * cos(beat) * kick), 'XYZ')); L.q.slerpQuaternions(flatFoot, q3, free);
      bend(L, sleep);
      for (const s of SOLE) { v.copy(s).multiplyScalar(L.size * (1 + 0.3 * free)).applyQuaternion(L.q).add(L.at); v.y -= MIDDLE; floorAt = min(floorAt, v.applyQuaternion(turn.quaternion).y); }
    }
    turn.position.set(0, -floorAt - 0.3 * dead * upside, cz * (1 - upside));

    // Neck and head. A negative bend looks up.
    const limp = dead * (1 - sleep), awake = (1 - sleep) * still, gazeX = awake * (1 - wind) * (1 - lunge) * (sin(t * 0.43) * 0.2 + sin(t * 0.71 + 2) * 0.12), search = upside * awake, out = 0.42 * lunge - 0.2 * wind - 0.28 * hurt + 0.12 * upside;
    const [, nk, bd, hd, jw] = bones; // neck, bend, head, jaw
    nk.position.copy(rest[1]); nk.position.z -= 0.6 * sleep; bd.position.copy(rest[2]).multiplyScalar(1 + out * 0.8); bd.position.z -= 0.24 * sleep; hd.position.copy(rest[3]).multiplyScalar(1 + out); hd.position.y -= 0.33 * sleep; hd.scale.setScalar(mix(1.22, 0.98, sleep)); hd.position.z -= 0.24 * sleep;
    nk.rotation.set(-0.1 * wind + 0.06 * lunge + 0.24 * limp * (1 - upside) - 0.1 * upside + 0.012 * breath, gazeX * 0.4 + 0.12 * search * sin(t * 0.9), 0);
    bd.rotation.set(-0.28 * wind + 0.3 * lunge - 0.12 * hurt + 0.34 * limp * (1 - upside) - 0.2 * upside * (1 + dead) + 0.03 * walk * sin(cycle * TAU * 2), gazeX * 0.6 + 0.28 * search * sin(t * 0.9 + 0.4), 0.1 * search * sin(t * 1.4));
    hd.rotation.set(0.34 * wind - 0.34 * lunge - 0.22 * hurt - 0.16 * dead - 0.2 * upside + 0.12 * search * sin(t * 1.7) + 0.05 * sleep, gazeX * 0.6 + 0.3 * hurt * still + 0.34 * search * sin(t * 0.9 + 0.9), 0.2 * hurt * still + 0.22 * search * sin(t * 1.4 + 1));
    jw.rotation.x = still * (0.2 * wind + 0.52 * sin(PI * clamp(p.strike ?? 0)) + 0.3 * hurt + (0.1 + 0.05 * sin(t * 3.1)) * upside) + 0.16 * dead;
    bones[BONE.tail].rotation.set(-0.15 * sleep - 0.3 * wind, (0.12 * sin(t * 1.1) + 0.2 * walk * sin(cycle * TAU) + 0.5 * search * sin(t * 5)) * awake, 0);
    const blink = max(0, 1 - abs(t / 4.1 % 1 - 0.5) * 34), shut = max(sleep, blink * still, 0.75 * hurt, 0.9 * dead);
    for (const L of lids) L.bone.quaternion.copy(L.q).multiply(q1.setFromEuler(e.set(mix(-0.3 + 0.12 * wind, 0.86, shut), 0, 0, 'XYZ'))).multiply(L.back);

    // Light: the heart beats, hard and bright when it lies open.
    const pulse = t * mix(4.2, 7.6, upside), beat = max(0, sin(pulse)) ** 6 + 0.6 * max(0, sin(pulse - 0.9)) ** 6, flash = hurt * upside;
    mats.heart.emissiveIntensity = still * mix(mix(0.7 + 0.2 * wind, 0.3 + 0.1 * breath, sleep), 1 + 0.4 * beat + 0.8 * flash, upside); mats.seam.emissiveIntensity = still * mix(mix(0.75 + 0.35 * wind, 0.28 + 0.1 * breath, sleep), 0.85 + 0.45 * beat + flash, upside);
    mats.eye.emissiveIntensity = still * (1.15 + 1.1 * wind + 0.5 * lunge) * (1 - 0.7 * sleep); mats.crystal.emissiveIntensity = 0.35 * still + 0.04;
    const swell = 1 + upside * still * (0.05 + 0.045 * beat); heart.scale.set(0.475 * swell, mix(0.07, 0.45, upside) * (1 + 0.14 * beat * upside * still) * (1 - 0.35 * dead), 0.53 * swell);
    plants.scale.setScalar(1 - 0.075 * free); plants.position.y = 0.0825 * free;
    for (const m of [mats.stone, mats.moss, mats.skin, mats.leaf]) m.color.lerpColors(white, grey, dead * 0.75); mats.gold.color.lerpColors(goldTint, grey, dead * 0.6);
  }
  pose({});

  // No sun comes in at the hall to throw its shadow, so a soft one lies on the floor under it.
  const disc = new THREE.CircleGeometry(1, 40).rotateX(-PI / 2).translate(0, 0.05, 0), n = disc.attributes.position.count;
  disc.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i === 3 ? 1 : 0)), 4)); // the middle alone is dark
  const shade = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  shade.scale.set(2.5, 1, 2.5); shade.name = 'slabback-shade';
  return { group, pose, shade, head: bones[BONE.head], heart };
}
