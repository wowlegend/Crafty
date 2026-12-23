// rock.ts — the Ember Rift's shapes: the island over the terrain worker's voxels (site.ts), the standing stones round it and
// the broken pieces that drift about it. Each is one geometry with its own light and dark at every corner. Built once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rockShape } from '../pieces.tsx';
import { LIP, RADIUS, edgeAt } from './site.ts';

/** The golden cracks' picture lies over this many metres (scripts/art/bake-rift.py). */
export const CRACKS_M = 56;
/** The rock is drawn this far past the voxels it hides, and stands this much over them. */
const PAST = 0.75, PROUD = 0.05;
const TURNS = 132, RINGS = 15;

/** The drawn edge along a bearing: the island's, or the lip's where that runs farther out. */
function rim(a: number) {
  const s = Math.sin(a), c = Math.cos(a), r = edgeAt(s, c) + PAST;
  if (c <= 0) return r;
  return Math.max(r, Math.min((LIP.to + PAST) / c, (LIP.half + PAST) / Math.max(1e-6, Math.abs(s))));
}
/** The wall of heat that stands along the edge while a run is on, so nobody rolls off in the middle of a fight: its corners in
 *  order, from one side of the lip's end round to the other. The end of the lip, where the beam is, stays open. */
export const WALL_H = 7;
export const wall = () => {
  const out: { x: number; z: number }[] = [{ x: LIP.half - 0.3, z: LIP.to + 1.6 }];
  const from = Math.asin((LIP.half - 0.3) / RADIUS), n = 40;
  for (let i = 0; i <= n; i++) {
    const a = from + (i / n) * (Math.PI * 2 - from * 2), r = edgeAt(Math.sin(a), Math.cos(a)) - 0.35;
    out.push({ x: Math.sin(a) * r, z: Math.cos(a) * r });
  }
  out.push({ x: 0.3 - LIP.half, z: LIP.to + 1.6 });
  return out;
};
/** The wall as it is drawn: `u` along it in steps of `every` metres, dark at its top. */
export function curtain(h: number, every = 6) {
  const pts = wall(), p: number[] = [], uv: number[] = [], c: number[] = [], index: number[] = [];
  let along = 0;
  pts.forEach((a, i) => {
    if (i) along += Math.hypot(a.x - pts[i - 1].x, a.z - pts[i - 1].z);
    [0, 0.35, 1].forEach((k) => { p.push(a.x, k * h, a.z); uv.push(along / every, k * 0.5); const v = (1 - k) ** 1.6; c.push(v, v, v); });
    if (i) for (const k of [0, 1]) { const b = (i - 1) * 3 + k; index.push(b, b + 3, b + 4, b, b + 4, b + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(index);
  return g;
}
const lump = (x: number, z: number) => Math.sin(x * 0.62 + 1) * Math.sin(z * 0.57 + 2) + 0.5 * Math.sin(x * 1.37 - z * 0.9) + 0.3 * Math.sin(z * 2.3 + x * 1.7);

function shaded(g: THREE.BufferGeometry, shade: (x: number, y: number, z: number) => number, warm: (y: number) => number = () => 0) {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = shade(p.getX(i), p.getY(i), p.getZ(i)), w = warm(p.getY(i));
    c[i * 3] = k * (1 + w); c[i * 3 + 1] = k * (1 + w * 0.25); c[i * 3 + 2] = k * (1 - w * 0.1);
  }
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

/** Moss over a shape's stone, as much at each corner as `much` says, 0 to 1. */
function mossy(g: THREE.BufferGeometry, much: (x: number, y: number, z: number) => number) {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, much(p.getX(i), p.getY(i), p.getZ(i))));
    c.setXYZ(i, c.getX(i) * (1 - k * 0.62), c.getY(i) * (1 - k * 0.36), c.getZ(i) * (1 - k * 0.8));
  }
  return g;
}

export interface Island { top: THREE.BufferGeometry; under: THREE.BufferGeometry }
/** The island in its own frame, `floor` at 0; both parts carry the cracks' picture seen from above. */
export function island(): Island {
  const top = new THREE.BufferGeometry(), under = new THREE.BufferGeometry();
  const tp = [0, PROUD, 0], ti: number[] = [], up: number[] = [], ui: number[] = [];
  const steps = [0.12, 0.22, 0.32, 0.42, 0.52, 0.6, 0.68, 0.76, 0.83, 0.89, 0.94, 1];
  for (const s of steps) for (let i = 0; i < TURNS; i++) {
    const a = (i / TURNS) * Math.PI * 2, r = rim(a) * s;
    tp.push(Math.sin(a) * r, s === 1 ? -0.12 : PROUD, Math.cos(a) * r);
  }
  for (let i = 0; i < TURNS; i++) {
    const n = (i + 1) % TURNS;
    ti.push(0, 1 + i, 1 + n);
    for (let k = 0; k < steps.length - 1; k++) { const o = 1 + k * TURNS, q = o + TURNS; ti.push(o + i, q + i, q + n, o + i, q + n, o + n); }
  }
  for (let k = 0; k <= RINGS; k++) {
    const s = k / RINGS;
    for (let i = 0; i < TURNS; i++) {
      const a = (i / TURNS) * Math.PI * 2, R = rim(a), body = edgeAt(Math.sin(a), Math.cos(a));
      // Down the broken side first, a little outward, and then in under to the deepest point.
      const side = Math.min(1, s * 5), into = Math.max(0, (s - 0.2) / 0.8), r = R * (1 + 0.03 * Math.sin(side * Math.PI)) * (1 - into) + 0.02;
      const deep = 3 + 10.5 * Math.sqrt(Math.max(0, 1 - (Math.min(r, body) / (body + 0.5)) ** 2));
      const x = Math.sin(a) * r, z = Math.cos(a) * r, spike = Math.max(0, lump(x * 1.6, z * 1.6)) ** 2 * 3.2 * into;
      const on = Math.min(1, s * 6), rough = lump(x + side * 3, z - side * 2) * 0.35 * on, chip = Math.sin(i * 127.1 + k * 311.7) * on; // broken, not worn
      up.push(x * (1 + rough * 0.03 + chip * 0.018), -0.12 - side * (deep - 0.12) * (into > 0 ? 1 : side) - spike - rough * 0.9 - chip * 0.35, z * (1 + rough * 0.03 + chip * 0.018));
    }
  }
  for (let k = 0; k < RINGS; k++) for (let i = 0; i < TURNS; i++) {
    const n = (i + 1) % TURNS, o = k * TURNS, q = o + TURNS;
    ui.push(o + i, q + i, q + n, o + i, q + n, o + n);
  }
  for (const [g, p, i] of [[top, tp, ti], [under, up, ui]] as const) {
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const uv = new Float32Array((p.length / 3) * 2);
    for (let v = 0; v < p.length / 3; v++) { uv[v * 2] = p[v * 3] / CRACKS_M + 0.5; uv[v * 2 + 1] = 0.5 - p[v * 3 + 2] / CRACKS_M; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex([...i]);
    g.computeVertexNormals();
  }
  mossy(shaded(top, (x, _y, z) => 0.82 + 0.1 * lump(x * 0.8, z * 0.8)), (x, _y, z) => (Math.hypot(x, z) / RADIUS) * 1.25 - 0.95 + 0.55 * lump(x * 0.9, z * 0.9));
  // Darker toward its root, and warm where its own light falls on it.
  const cut = under.toNonIndexed();
  cut.computeVertexNormals();
  mossy(shaded(cut, (_x, y) => Math.max(0.5, 1 + y * 0.045), (y) => Math.min(0.3, Math.max(0, -y - 3) * 0.03)), (x, y, z) => 0.75 + y * 0.42 + 0.5 * lump(x, z));
  return { top, under: cut };
}

/** The standing stones: ten, and a gap each side of the lip. Where each stands, how tall and how it leans. */
export const STONES = Object.freeze(Array.from({ length: 10 }, (_, i) => {
  const a = 0.5 + (i / 9) * (Math.PI * 2 - 1), r = edgeAt(Math.sin(a), Math.cos(a)) - 1.3;
  return Object.freeze({ x: Math.sin(a) * r, z: Math.cos(a) * r, a, h: 5.2 + 1.9 * Math.sin(i * 2.7 + 1), lean: 0.09 * Math.sin(i * 4.1) + 0.05, w: 0.95 + 0.16 * Math.sin(i * 1.9) });
}));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number) =>
  g.clone().applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz)));

/** Where a stone stands, as a matrix; its burning mark (scene.tsx) lies on the face it turns to the middle. */
export const stoneAt = (s: typeof STONES[number]) => new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.h / 2 - 0.3, s.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(s.lean, s.a, 0, 'YXZ')), new THREE.Vector3(s.w * 1.5, s.h, s.w * 1.3));
export const markAt = (s: typeof STONES[number]) => stoneAt(s).multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.04, -0.262), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), new THREE.Vector3(0.1, 0.56, 1)));

/** One standing stone, a metre wide and tall: a blade of basalt, broken off at the top. */
function blade() {
  const g = new THREE.CylinderGeometry(0.32, 0.56, 1, 6, 7).rotateY(Math.PI / 6), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = y + 0.5;
    const cut = k > 0.99 ? x * 0.55 - z * 0.25 : 0;
    p.setXYZ(i, x * (1 + 0.05 * lump(y * 9, z * 5)), y + cut, z * 0.62 * (1 + 0.03 * lump(y * 8 + 3, x * 5)));
  }
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  flat.deleteAttribute('uv');
  return flat;
}

/** Every stone in one geometry, with rubble at its foot. */
export function stones() {
  const b = blade(), parts: THREE.BufferGeometry[] = [];
  STONES.forEach((s, i) => {
    parts.push(b.clone().applyMatrix4(stoneAt(s)));
    for (let k = 0; k < 3; k++) {
      const a = s.a + (k - 1) * 0.075, r = Math.hypot(s.x, s.z) - 0.9 + (k % 2) * 0.7, z = 0.3 + 0.22 * ((i * 7 + k * 5) % 4) / 3;
      const g = put(rockShape((i + k) % 4), Math.sin(a) * r, z * 0.3, Math.cos(a) * r, 0, i + k, 0, z, z * 0.8, z);
      g.deleteAttribute('uv');
      parts.push(g);
    }
  });
  return mossy(shaded(mergeGeometries(parts)!, (_x, y) => 0.7 + Math.min(0.35, y * 0.09)), (x, y, z) => (y > 3.4 ? (y - 3.4) * 0.5 : 0.5 - y * 0.6) + 0.45 * lump(x * 1.4, z * 1.4 + y));
}

/** The pieces that broke off, on their way round the island: `tier` 0 or 1, each turning its own way. */
export function drift(tier: number) {
  const parts = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + tier * 0.4, k = ((i * 5 + tier * 3) % 9) / 9, r = 27 + k * 10, s = 0.7 + ((i * 7 + tier) % 5) * 0.55;
    const g = put(rockShape(i % 4), Math.sin(a) * r, (tier ? 7 : -7) * (0.35 + k), Math.cos(a) * r, i, i * 2, 0, s * 1.3, s, s);
    g.deleteAttribute('uv');
    return g;
  });
  return shaded(mergeGeometries(parts)!, () => 0.85);
}
