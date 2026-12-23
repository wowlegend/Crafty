// serpentShape.ts: the Tidewyrm's body as numbers and meshes: a spine that swims, rears over its angler and slides under again,
// a skin drawn over it every frame, and the head. Metres, in the world.
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';

/** How much larger than its numbers below it is drawn. */
export const BIG = 2.1;
export const BONES = 44, STEP = 0.52 * BIG; // the spine's joints, metres apart
const ROUND = 12;
const BACK = '#0E5E6B', SIDE = '#1FA39A', BELLY = '#F3E3B4', FIN = '#FF7A2A', DARK = '#0A3440';
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** How thick it is at joint `i`, metres from the spine. */
export const girth = (i: number) => BIG * (0.2 + 0.72 * smooth(i / 9) * (1 - smooth((i - 12) / (BONES - 13)) * 0.93));

interface Swim { x: number; z: number; face: number; dx: number; dz: number; time: number; rear: number; sunk: number; speed: number }
/**
 * Where its joints are: `out` is BONES vectors. The head is at (x, z) by the sea's `face`, the body trailing away along
 * (dx, dz) from its angler. `rear` 0 to 1 lifts the neck out of the water and leans it over them; `sunk` metres takes
 * the whole of it under; `speed` is how hard it swims.
 */
export function poseSpine(out: THREE.Vector3[], { x, z, face, dx, dz, time, rear, sunk, speed }: Swim) {
  const beat = time * (1.6 + speed);
  for (let i = 0; i < BONES; i++) {
    const back = i * STEP, u = i / (BONES - 1);
    const neck = 1 - smooth(i / 15), lift = rear * neck;
    const bend = Math.sin(beat - i * 0.3) * BIG * (0.4 + 1.5 * u) * (1 - 0.8 * lift);
    const hump = Math.sin(beat * 0.8 - i * 0.42) * 1.05 * BIG - 0.7;
    // Reared, the neck stands in an S: back from the water, then forward over the angler.
    const lean = BIG * rear * (Math.sin(Math.min(1, i / 15) * Math.PI) * 2.2 - 3.4 * smooth(1 - i / 7));
    const along = back * (1 - 0.72 * lift) + lean;
    out[i].set(x + dx * along - dz * bend, face + hump * (1 - lift) + 5.6 * BIG * lift - sunk * (1 - 0.15 * u), z + dz * along + dx * bend);
  }
  return out;
}

const _t = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** The skin: BONES rings of ROUND, and a ridge of fin along the back. */
export function skinGeometry() {
  const verts = BONES * (ROUND + 2), g = new THREE.BufferGeometry();
  const col = new Float32Array(verts * 3), c = new THREE.Color(), k = { back: new THREE.Color(BACK), side: new THREE.Color(SIDE), belly: new THREE.Color(BELLY), fin: new THREE.Color(FIN), scute: new THREE.Color('#B9743A'), dark: new THREE.Color(DARK) };
  const index: number[] = [];
  for (let i = 0; i < BONES; i++) {
    const at = i * (ROUND + 2);
    for (let j = 0; j < ROUND; j++) {
      const up = Math.sin((j / ROUND) * Math.PI * 2);
      if (up > 0) c.copy(k.side).lerp(k.back, smooth(up * 1.4)); else c.copy(k.side).lerp(k.belly, smooth((-up - 0.45) * 5));
      if (up > -0.5 && i % 4 < 2) c.lerp(k.dark, 0.5);
      if (up < -0.6 && i % 2) c.lerp(k.scute, 0.55); // plates across the belly
      col.set([c.r, c.g, c.b], (at + j) * 3);
      if (i + 1 < BONES) { const a = at + j, b = at + ((j + 1) % ROUND), n = ROUND + 2; index.push(a, a + n, b, b, a + n, b + n); }
    }
    col.set([k.dark.r, k.dark.g, k.dark.b], (at + ROUND) * 3);
    col.set([k.fin.r, k.fin.g, k.fin.b], (at + ROUND + 1) * 3);
    if (i + 1 < BONES) { const a = at + ROUND, n = ROUND + 2; index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

const AXES = ['x', 'y', 'z'] as const;
/** Draw the skin over a posed spine. */
export function wrapSkin(g: THREE.BufferGeometry, spine: readonly THREE.Vector3[]) {
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
  for (let i = 0; i < BONES; i++) {
    _t.copy(spine[Math.min(BONES - 1, i + 1)]).sub(spine[Math.max(0, i - 1)]).normalize();
    _r.crossVectors(_up, _t);
    if (_r.lengthSq() < 0.01) _r.set(1, 0, 0);
    _r.normalize();
    _u.crossVectors(_t, _r);
    const r = girth(i), at = i * (ROUND + 2), s = spine[i];
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), q = (at + j) * 3;
      for (let k = 0; k < 3; k++) {
        const e = AXES[k], d = _r[e] * ca + _u[e] * sa;
        n[q + k] = d;
        p[q + k] = s[e] + d * r;
      }
    }
    const spike = r * (0.35 + 0.75 * (i % 3 === 0 ? 1 : 0.35)) * Math.min(1, i / 3);
    for (let m = 0; m < 2; m++) {
      const q = (at + ROUND + m) * 3, h = r * 0.92 + m * spike;
      p[q] = s.x + _u.x * h; p[q + 1] = s.y + _u.y * h; p[q + 2] = s.z + _u.z * h;
      n[q] = _r.x; n[q + 1] = _r.y; n[q + 2] = _r.z;
    }
  }
  g.getAttribute('position').needsUpdate = true;
  g.getAttribute('normal').needsUpdate = true;
}

/** Painted parts joined into one mesh. Each part is [geometry, colour]. */
type Part = [THREE.BufferGeometry, string];
function joined(parts: Part[]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, c = new THREE.Color(hex), n = g.getAttribute('position').count;
    for (const v of g.getAttribute('position').array) pos.push(v);
    for (const v of g.getAttribute('normal').array) nor.push(v);
    for (let i = 0; i < n; i++) col.push(c.r, c.g, c.b);
    g0.dispose(); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(x, y, z);
const cone = (r: number, h: number, tip: Triple, x: number, y: number, z: number) => {
  const g = new THREE.ConeGeometry(r, h, 7).translate(0, h / 2, 0);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, new THREE.Vector3(...tip).normalize())).translate(x, y, z);
};
const both = (f: (side: number) => Part) => [f(1), f(-1)];
const RAYS: readonly [angle: number, length: number][] = [[-0.95, 1.35], [-0.45, 1.8], [0.05, 2.1], [0.55, 2.2], [1.05, 1.95], [1.5, 1.5]]; // the frill's ribs: angle, length
const rib = (s: number, [a, l]: (typeof RAYS)[number], k = 1) => new THREE.Vector3(s * Math.cos(a) * l * k, Math.sin(a) * l * k + 0.1, -0.35 - 0.5 * k);
/** The frill on side `s`: a web of cloth-thin skin between its ribs, drawn in at each middle. */
function frill(s: number) {
  const at: number[] = [];
  for (let i = 0; i + 1 < RAYS.length; i++) {
    const root = new THREE.Vector3(s * 0.5, 0.1, -0.3), a = rib(s, RAYS[i]), b = rib(s, RAYS[i + 1]);
    const mid = a.clone().add(b).multiplyScalar(0.5).lerp(root, 0.2);
    for (const v of [root, a, mid, root, mid, b]) at.push(v.x, v.y, v.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

/** The skull, looking down +z from where the neck ends, and the jaw, which opens about its own hinge at the origin. */
export function headGeometry() {
  const teeth = (y: number, dir: number, n: number, len: number) => Array.from({ length: n }, (_, i) => both((s) => [cone(0.055, len, [0, dir, 0.15], s * (0.4 - 0.035 * i), y, 0.75 + i * 0.27), '#FFF8E4'])).flat();
  const skull = joined([
    [ball(0.78, 1, 0.82, 1.15, 0, 0.16, 0.15), BACK],
    [ball(0.62, 0.86, 0.5, 1.7, 0, 0.12, 1.1), SIDE],
    [ball(0.3, 1.1, 0.7, 0.9, 0, 0.3, 1.9), BACK],
    ...both((s) => [ball(0.09, 1, 1, 1, s * 0.17, 0.46, 2.06), DARK]),
    ...both((s) => [new THREE.BoxGeometry(0.62, 0.2, 0.95).rotateZ(s * 0.5).translate(s * 0.5, 0.66, 0.68), DARK]), // the brows, drawn down between the eyes
    ...both((s) => [cone(0.17, 1.25, [s * 0.35, 0.75, -1], s * 0.42, 0.62, -0.1), '#FFE2A0']),
    ...both((s) => [cone(0.12, 0.8, [s * 0.9, 0.3, -1], s * 0.68, 0.2, -0.15), '#FFE2A0']),
    ...both((s) => [frill(s), FIN]),
    ...[1, -1].flatMap((s) => RAYS.map((r): Part => [cone(0.07, r[1] * 1.12, rib(s, r).sub(new THREE.Vector3(s * 0.5, 0.1, -0.3)).toArray(), s * 0.5, 0.1, -0.3), '#FFE2A0'])),
    ...teeth(-0.06, -1, 5, 0.3),
  ]);
  const eyes = joined(both((s) => [ball(0.2, 0.8, 1, 1, s * 0.56, 0.42, 0.82), '#FFD23A']));
  const jaw = joined([
    [ball(0.56, 0.78, 0.26, 1.8, 0, -0.1, 0.98), SIDE],
    [ball(0.42, 0.72, 0.16, 1.75, 0, 0.0, 1), '#8E1F36'],
    [ball(0.2, 0.7, 0.3, 2.6, 0, 0.1, 1), '#F0607A'],
    ...teeth(0.02, 1, 4, 0.24).map(([g, c]): Part => [g.translate(0, 0, 0.1), c]),
  ]);
  return { skull, eyes, jaw };
}
