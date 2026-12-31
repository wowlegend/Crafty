// rock.ts — the Ember Rift's shapes: the island over the terrain worker's voxels (site.ts), the standing stones round it and
// the broken pieces that drift about it. Each is one geometry with its own light and dark at every corner. Built once.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { send, type Sent } from '../../render/placeFile.ts';
import { weld } from '../../render/weld.ts';
import { LIP, RADIUS, edgeAt } from './site.ts';
import { shapeOf } from '../../utils/shapes.ts';

/** The golden cracks' picture lies over this many metres (scripts/art/bake-rift.py). */
const CRACKS_M = 56;
/** The rock is drawn this far past the voxels it hides, and stands this much over them. */
const PAST = 0.75, PROUD = 0.05;
const TURNS = 132;

/** The drawn edge along a bearing: the island's, or the lip's where that runs farther out. */
function rim(a: number) {
  const s = Math.sin(a), c = Math.cos(a), r = edgeAt(s, c) + PAST;
  if (c <= 0) return r;
  return Math.max(r, Math.min((LIP.to + PAST) / c, (LIP.half + PAST) / Math.max(1e-6, Math.abs(s))));
}
/** A bearing of the ring of corners, moved onto the lip's own corners where it is next to one: else they are cut off and its blocks look out. */
function bearing(a: number) {
  const b = ((a + Math.PI) % (Math.PI * 2)) - Math.PI, off = Math.abs(b), to = Math.abs(off - 0.131) < 0.0218 ? Math.atan2(LIP.half + PAST, LIP.to + PAST) : Math.abs(off - 0.1745) < 0.0218 ? 0.1555 : off;
  return Math.sign(b) * to;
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
/** The wall as it is drawn: `u` along it in steps of six metres, dark at its top. */
export function curtain(h: number) {
  const pts = wall(), p: number[] = [], uv: number[] = [], c: number[] = [], index: number[] = [];
  let along = 0;
  pts.forEach((a, i) => {
    if (i) along += Math.hypot(a.x - pts[i - 1].x, a.z - pts[i - 1].z);
    [0, 0.35, 1].forEach((k) => { p.push(a.x, k * h, a.z); uv.push(along / 6, k * 0.5); const v = (1 - k) ** 1.6; c.push(v, v, v); });
    if (i) for (const k of [0, 1]) { const b = (i - 1) * 3 + k; index.push(b, b + 3, b + 4, b, b + 4, b + 1); }
  });
  return shapeOf({ position: p, uv, color: c }, index);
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

/** A number from 0 to 1 for a whole number, the same on every screen. */
const dice = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** A sheet of corners, `turns` round and as many rings as `at` was asked for, closed round; wound to face out from under it. */
function sheet(turns: number, rings: number, at: (i: number, k: number) => readonly [number, number, number]) {
  const p: number[] = [], index: number[] = [];
  for (let k = 0; k <= rings; k++) for (let i = 0; i < turns; i++) p.push(...at(i, k));
  for (let k = 0; k < rings; k++) for (let i = 0; i < turns; i++) {
    const n = (i + 1) % turns, o = k * turns, q = o + turns;
    index.push(o + i, q + i, q + n, o + i, q + n, o + n);
  }
  return shapeOf({ position: p }, index);
}

/** The great spires that hang from the island: where each has its root, how far it reaches and how wide it is there. */
const SPIRES = [[1.5, -1, 23, 8.5], [-7.5, 4, 17.5, 5.6], [7, 7.5, 16, 5.2], [9.5, -6, 17, 5.4], [-4.5, -9.5, 18.5, 5.8], [-13, -4.5, 12.5, 4.2], [2.5, 14, 11.5, 3.8], [14.5, 2, 11.5, 3.6], [4.5, -15, 11.5, 3.8], [-11, 11.5, 10.5, 3.4]] as const;
const COLUMNS = 48, TURNS_UNDER = COLUMNS * 3, SIDE_RINGS = 5, UNDER_RINGS = 24;
/** How far down the terrain worker's blocks go `r` metres out (site.ts), and a little over: never less rock than that. */
const held = (r: number) => Math.max(3.1, 1 + 10.2 * Math.sqrt(Math.max(0, 1 - (Math.max(0, r - 0.9) / RADIUS) ** 2)));
/** How far the rock hangs under a local point, `r` of `R` metres out: a hill's root, turned over. */
function hangs(x: number, z: number, r: number, R: number) {
  let deep = Math.max(held(r), 22 * Math.max(0, 1 - r / R) ** 1.12);
  for (const [sx, sz, h, w] of SPIRES) {
    const d = Math.hypot(x - sx, z - sz) / (w * (1 + 0.22 * Math.sin(Math.atan2(x - sx, z - sz) * 5 + sx)));
    if (d < 1.6) deep = Math.max(deep, h - (h - 5) * (d / 1.6) ** 0.72);
  }
  return deep;
}

// The island in its own frame, `floor` at 0, in three parts that are each made in a frame of their own (scene.tsx); the two of
// stone carry the cracks' picture seen from above.
export function islandTop() {
  const steps = [0, 0.12, 0.22, 0.32, 0.42, 0.52, 0.6, 0.68, 0.76, 0.83, 0.89, 0.94, 1, 1];
  const top = sheet(TURNS, steps.length - 1, (i, k) => {
    const a = bearing((i / TURNS) * Math.PI * 2), r = rim(a) * steps[k] - (k === steps.length - 2 ? 0.25 : 0); // flat to the very edge, or the blocks look out
    return [Math.sin(a) * r, k === steps.length - 1 ? -0.12 : PROUD, Math.cos(a) * r];
  });
  const flat = top.getAttribute('position');
  top.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: flat.count * 2 }, (_, q) => (q % 2 ? 0.5 - flat.getZ(q >> 1) / CRACKS_M : flat.getX(q >> 1) / CRACKS_M + 0.5)), 2));
  top.computeVertexNormals();
  return mossy(shaded(top, (x, _y, z) => 0.82 + 0.1 * lump(x * 0.8, z * 0.8)), (x, _y, z) => (Math.hypot(x, z) / RADIUS) * 1.25 - 0.95 + 0.55 * lump(x * 0.9, z * 0.9));
}
export function islandUnder() {
  // Broken basalt: columns round the edge, each standing out and ending as it broke, and spires where the hill's root was. The picture's
  // veins run on down the side and in under it, never drawn out along it.
  const uv: number[] = [];
  const under = sheet(TURNS_UNDER, SIDE_RINGS + UNDER_RINGS, (i, k) => {
    const col = Math.floor(i / 3), a = bearing(((i + ((i % 3) - 1) * 0.42) / TURNS_UNDER) * Math.PI * 2), s = Math.sin(a), c = Math.cos(a), R = rim(a), body = edgeAt(s, c);
    const pack = dice(Math.floor(col / 4) + 90), foot = hangs(s * R, c * R, R, R) + 1.9 * dice(col + 40) + 2.6 * pack, out = (dice(col) - 0.3) * 0.8 + (pack - 0.5) * 0.9;
    const see = (r: number) => { uv.push((s * r) / CRACKS_M + 0.5, 0.5 - (c * r) / CRACKS_M); };
    if (k <= SIDE_RINGS) {
      const t = k / SIDE_RINGS, under = Math.min(1, Math.max(0, foot * t - 2.2) / 1.6); // the blocks go down two metres here, and it must not come in before
      const broken = dice(col * 5 + 3) < 0.35 ? 0.7 * dice(col + 9) : 0, r = R + Math.max(0, out) * Math.min(1, t * 6) + (Math.min(0, out) - broken - 0.9 * t) * under;
      see(R - foot * t * 0.8);
      return [s * r, -0.12 - (foot - 0.12) * t, c * r];
    }
    const into = (k - SIDE_RINGS) / UNDER_RINGS, r = Math.max(0.02, (R + out - 0.9) * (1 - into)), x = s * r, z = c * r;
    const joint = (dice(Math.round(x * 0.75) * 31 + Math.round(z * 0.75) * 57) - 0.3) * 1.5 * Math.min(1, into * 8);
    see((R - foot * 0.8) * (1 - into));
    return [x, -Math.max(hangs(x, z, r, body) + joint + 0.5 * lump(x * 1.3, z * 1.3), held(r), (1 - Math.min(1, into * 5)) * foot), z];
  });
  under.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Darker toward its root, and warm where its own light falls on it.
  const cut = toCreasedNormals(under, 0.55);
  return mossy(shaded(cut, (_x, y) => Math.max(0.55, 1 + y * 0.03), (y) => Math.min(0.3, Math.max(0, -y - 3) * 0.03)), (x, y, z) => 0.8 + y * 0.36 + 0.5 * lump(x, z));
}

/** The same rock to a body, a side of two metres to a corner: what a glider and a swimmer meet from below, or they are inside it and see its far walls from within. */
export function underSolid() {
  const turns = 60, rings = 14;
  return sheet(turns, rings, (i, k) => {
    const a = (i / turns) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), R = rim(a) - 0.4, body = edgeAt(s, c), into = Math.max(0, k - 1) / (rings - 1), r = Math.max(0.02, R * (1 - into)), x = s * r, z = c * r;
    return [x, k ? -hangs(x, z, r, body) - 2 * (1 - into) : -1, z];
  });
}

const DARK = new THREE.Color('#41631F'), FRESH = new THREE.Color('#9CCB3E'), DRY = new THREE.Color('#B9B45A'), WOOD = new THREE.Color('#8A7153'), LEAF = new THREE.Color('#6FA634');
const round = (a: number, r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
/** What grows: blades, roots, ivy and small trees, triangle by triangle, each with its own colour. */
class Growth {
  p: number[] = []; n: number[] = []; c: number[] = [];
  tri(out: THREE.Vector3, pts: readonly THREE.Vector3[], ...cols: readonly THREE.Color[]) { pts.forEach((v, i) => { this.p.push(v.x, v.y, v.z); this.n.push(out.x, out.y, out.z); this.c.push(cols[i].r, cols[i].g, cols[i].b); }); }
  /** A leaf's: seen from both sides, and lit the same on both, as light goes through it. */
  thin(out: THREE.Vector3, [a, b, c]: readonly THREE.Vector3[], ca: THREE.Color, cb: THREE.Color, cc: THREE.Color) { this.tri(out, [a, b, c], ca, cb, cc); this.tri(out, [a, c, b], ca, cc, cb); }
  /** One blade from `foot`, leaning along the bearing `a`; `over` an edge it falls. */
  blade(foot: THREE.Vector3, a: number, long: number, over: boolean, q: number, wide = 1) {
    const w = wide * (0.011 + 0.014 * dice(q + 5000)), out = round(a, 1, 0.9).normalize(), side = round(a + Math.PI / 2, w, 0), sway = (dice(q + 11000) - 0.5) * 0.35;
    const mid = foot.clone().add(round(a, long * 0.36, long * (over ? 0.16 : 0.6))), end = foot.clone().add(round(a, long * (over ? 0.52 : 0.62), long * (over ? -0.62 : 0.86))).addScaledVector(side, sway / w);
    const tip = dice(q + 13000) < 0.2 ? DRY : FRESH, half = DARK.clone().lerp(tip, 0.55), l = foot.clone().sub(side), r = foot.clone().add(side), ml = mid.clone().addScaledVector(side, -0.8), mr = mid.clone().addScaledVector(side, 0.8);
    this.thin(out, [l, r, mr], DARK, DARK, half); this.thin(out, [l, mr, ml], DARK, half, half); this.thin(out, [ml, mr, end], half, half, tip);
  }
  /** A round stem along `line`, `thick` at its foot. */
  stem(line: readonly THREE.Vector3[], thick: number, thin = 0.2) {
    const ring = [0, 1, 2, 3].map((q) => round((q * Math.PI * 2) / 3, 1, 0)), n = line.length - 1;
    for (let k = 0; k < n; k++) for (let e = 0; e < 3; e++) {
      const t0 = thick * (1 - (k / n) * (1 - thin)), t1 = thick * (1 - ((k + 1) / n) * (1 - thin)), o = ring[e].clone().add(ring[e + 1]).normalize();
      const A = line[k].clone().addScaledVector(ring[e], t0), B = line[k].clone().addScaledVector(ring[e + 1], t0), C = line[k + 1].clone().addScaledVector(ring[e + 1], t1), D = line[k + 1].clone().addScaledVector(ring[e], t1);
      const up = line[k + 1].y > line[k].y; // a trunk goes up and a root down: each is seen from without
      this.tri(o, up ? [A, C, D] : [A, D, C], WOOD, WOOD, WOOD); this.tri(o, up ? [A, B, C] : [A, C, B], WOOD, WOOD, WOOD);
    }
  }
  /** A leaf out from `v` along the bearing `b`; lit as `face` says. */
  leaf(v: THREE.Vector3, b: number, s: number, face: THREE.Vector3, col: THREE.Color, drop = 1) {
    const sd = round(b + Math.PI / 2, s * 0.62, 0), end = v.clone().add(round(b, s, -s * 1.15 * drop));
    this.thin(face, [v.clone().sub(sd), end, v.clone().add(sd)], col, col, col);
  }
  /** A small tree that the wind has bent, `h` metres tall. */
  tree(foot: THREE.Vector3, h: number, q: number) {
    const b = dice(q) * Math.PI * 2, line = [0, 0.3, 0.62, 1].map((u) => foot.clone().add(round(b, h * 0.3 * Math.sin(u * 2.4), u * h * 0.72)));
    this.stem([foot.clone().add(new THREE.Vector3(0, -0.2, 0)), ...line.slice(1)], h * 0.055, 0.35);
    const pads = [[0.12, 0.98, 0.36], [0.42, 0.74, 0.27], [-0.32, 0.7, 0.25], [0.08, 0.6, 0.2]] as const;
    pads.forEach(([away, up, wide], j) => {
      const mid = foot.clone().add(round(b + j * 1.9, h * Math.abs(away), up * h));
      if (j) this.stem([line[2], line[2].clone().lerp(mid, 0.6), mid], h * 0.025, 0.4);
      for (let l = 0; l < 120; l++) {
        const e = q * 131 + j * 200 + l, t = Math.acos(1 - 1.55 * dice(e)), f = dice(e + 0.5) * Math.PI * 2, d = new THREE.Vector3(Math.sin(t) * Math.sin(f), Math.cos(t), Math.sin(t) * Math.cos(f));
        const at = mid.clone().add(new THREE.Vector3(d.x * wide, d.y * wide * 0.5, d.z * wide).multiplyScalar(h * (0.72 + 0.3 * dice(e + 0.7))));
        this.leaf(at, f, h * 0.085 * (0.8 + 0.5 * dice(e + 0.2)), d.clone().setY(d.y + 0.5).normalize(), DARK.clone().lerp(FRESH, Math.min(1, Math.max(0, 0.45 + 0.45 * d.y + 0.3 * (dice(e + 0.9) - 0.5)))), 0.5);
      }
    });
  }
  /** A root that hangs free from `foot`, `long` metres of it, with ivy down it if it is a thick one. */
  root(foot: THREE.Vector3, out: number, long: number, thick: number, q: number) {
    // It bows over the edge first: straight out and then down, it stood there like bent wire.
    const parts = 9, bow = [[-0.15, 0.04], [0.22, 0.06], [0.52, -0.12], [0.72, -0.5]], line = Array.from({ length: parts + 1 }, (_, k) => {
      if (k < bow.length) return foot.clone().add(round(out, bow[k][0], bow[k][1]));
      const u = (k - bow.length + 1) / (parts - bow.length + 1); return foot.clone().add(round(out + 0.5 * u * Math.sin(u * 5 + q), 0.75 + 0.25 * u * Math.sin(u * 4 + q * 2), -0.5 - (long - 0.5) * u));
    });
    this.stem(line, thick);
    if (thick < 0.05) return;
    for (let l = 0; l < parts * 6; l++) {
      const e = q * 97 + l, u = (l / (parts * 6)) * parts, k = Math.floor(u), b = dice(e + 0.3) * Math.PI * 2;
      this.leaf(line[k].clone().lerp(line[k + 1], u - k).add(round(b, 0.05, 0)), b, 0.17 + 0.16 * dice(e + 0.6), round(b, 1, 0.55).normalize(), LEAF.clone().lerp(FRESH, dice(e + 0.9) * 0.6));
    }
  }
  /** `stay` corners of it are for every distance; the blades after them are for whoever is near (scene.tsx). */
  geometry(stay: number) {
    const g = shapeOf({ position: this.p, normal: this.n, color: this.c });
    g.userData.stay = stay;
    return g;
  }
}

/** Which way is out over the edge at a bearing: along the lip's sides that is not away from the middle. */
function outward(a: number) {
  const b = round(a + 0.004, rim(a + 0.004), 0).sub(round(a - 0.004, rim(a - 0.004), 0));
  return Math.atan2(-b.z, b.x);
}
/** On its edge: grass that stands on it and falls over it, and roots that hang free under it. */
export function islandGreen() {
  const g = new Growth();
  for (let i = 0; i < 74; i++) {
    const a = ((i + dice(i + 20) * 0.9) / 74) * Math.PI * 2;
    if (Math.cos(a) > 0.95) continue; // none by the lip, where a player stands an arm's length from them
    g.root(round(a, rim(a), 0), outward(a), 1.8 + 8 * dice(i + 60) ** 1.7, 0.03 + 0.05 * dice(i + 80), i);
  }
  const stay = g.p.length / 3;
  for (let i = 0; i < 2300; i++) {
    const a = dice(i) * Math.PI * 2, R = rim(a);
    if (lump(Math.sin(a) * R * 0.5, Math.cos(a) * R * 0.5) < dice(i + 0.5) * 1.6 - 1.1) continue; // in clumps, with bare rock between
    const over = dice(i + 7000) < 0.55, out = outward(a);
    g.blade(round(a, R, over ? 0 : PROUD).add(round(out, over ? -0.05 : -0.05 - dice(i + 9000) * 1.1, 0)), out + (dice(i + 8000) - 0.5) * 0.9, (0.35 + 0.75 * dice(i + 3000)) * (over ? 1.25 : 0.8), over, i);
  }
  return g.geometry(stay);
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
      parts.push(put(clod(i * 3 + k, true), Math.sin(a) * r, z * 0.3, Math.cos(a) * r, 2 + k, i + k, 0, z, z * 0.8, z));
    }
  });
  return mossy(shaded(mergeGeometries(parts)!, (_x, y) => 0.7 + Math.min(0.35, y * 0.09)), (x, y, z) => (y > 3.4 ? (y - 3.4) * 0.5 : 0.5 - y * 0.6) + 0.45 * lump(x * 1.4, z * 1.4 + y));
}

/** A piece of the hill about a metre from its middle to its edge: flat and green on top, broken under. */
function clod(seed: number, small: boolean) {
  const turns = small ? 6 : 15, rings = small ? 5 : 8, sides = Array.from({ length: 5 }, (_, i) => 0.78 + 0.4 * dice(seed * 9 + i));
  const g = sheet(turns, rings, (i, k) => {
    const a = (i / turns) * Math.PI * 2, c = Math.floor((i / turns) * 5), R = sides[c] + 0.08 * Math.sin(a * 7 + seed);
    if (k < 3) return [Math.sin(a) * R * [0, 0.55, 0.94][k], [0.1, 0.09, 0][k], Math.cos(a) * R * [0, 0.55, 0.94][k]];
    const t = (k - 3) / (rings - 3), r = R * Math.max(0, 1 - t ** 1.7) * (1 + 0.12 * (dice(seed + c * 7 + k) - 0.5)) + 0.01, lean = 0.25 * t * (dice(seed + 3) - 0.5);
    return [Math.sin(a) * r + lean, -0.1 - (0.75 + 0.75 * dice(seed + 5)) * t - 0.22 * dice(seed * 3 + c * 13 + k * 5) * t * (1 - t) * 4, Math.cos(a) * r];
  });
  return toCreasedNormals(g, 0.6);
}

/** The pieces that broke off, on their way round the island: `tier` 0 or 1, each turning its own way, clear of the lip and of the beam; `green` is what grows on the great ones. */
export function drift(tier: number) {
  const grown = new Growth(), lawns: [THREE.Vector3, number, number][] = [];
  const parts = Array.from({ length: 9 + 26 }, (_, i) => {
    const small = i >= 9, a = small ? dice(i + tier * 50) * Math.PI * 2 : (i / 9) * Math.PI * 2 + tier * 0.4, k = small ? dice(i * 3 + tier) : ((i * 5 + tier * 3) % 9) / 9;
    const s = small ? 0.12 + 0.3 * dice(i + 90) : 0.9 + ((i * 7 + tier) % 5) * 0.6, r = 32 + s * 1.3 + k * 8, y = (tier ? 7 : -7) * (0.35 + (small ? dice(i + 70) * 1.6 : k));
    const mid = round(a, r, y);
    if (s > 1.2) {
      for (let q = 0; q < s * 2.4; q++) { const b = dice(q + i * 9) * Math.PI * 2; grown.root(mid.clone().add(round(b, s * 0.8, 0)), b, s * (0.8 + 1.4 * dice(q + i)), 0.025 + 0.045 * dice(q * 3 + i), q + i * 11); }
      if (s > 2) grown.tree(mid.clone().add(round(i, s * 0.2, s * 0.06)), s * (1.25 + 0.5 * dice(i)), i + tier * 9);
      lawns.push([mid, s, i]);
    }
    return put(clod(i + tier * 40, small), mid.x, mid.y, mid.z, small ? i : 0, i * 2, 0, s * (small ? 1.25 : 1.1), s * 1.1, s * (small ? 1 : 1.1));
  });
  const stay = grown.p.length / 3;
  for (const [mid, s, i] of lawns) for (let q = 0; q < s * 26; q++) {
    const b = dice(q + i * 400) * Math.PI * 2, over = q % 3 === 0, out = s * (over ? 0.92 : 0.95 * Math.sqrt(dice(q + i * 400 + 0.4)));
    grown.blade(mid.clone().add(round(b, out, s * (over ? 0.02 : 0.08))), b, (0.3 + 0.5 * dice(q + i)) * (over ? 0.9 : 0.7), over, q + i * 77, 2.4);
  }
  const g = shaded(mergeGeometries(parts)!, () => 0.9), n = g.getAttribute('normal');
  // Green lies on what faces the sky.
  let i = 0;
  return { stone: mossy(g, () => (n.getY(i++) - 0.55) * 3), green: grown.geometry(stay) };
}

/** All of it as a message carries it: a third of a second's work, which is a worker's (missions/halls/quarry.ts). */
export type RiftShapes = Record<'top' | 'under' | 'green' | 'stones', Sent> & { drift: { stone: Sent; green: Sent }[] };
export const riftShapes = (): RiftShapes => ({
  top: send(weld(islandTop())), under: send(weld(islandUnder())), green: send(weld(islandGreen())), stones: send(weld(stones())),
  drift: [0, 1].map((tier) => { const { stone, green } = drift(tier); return { stone: send(weld(stone)), green: send(weld(green)) }; }),
});
