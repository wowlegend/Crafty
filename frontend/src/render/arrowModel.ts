// arrowModel.ts: what an archer's arrow looks like: a crooked shaft, a barbed head of bone and three black feathers with red ends, and behind it a streak that
// shows where it came from in the dark. Two geometries, each drawn once for every arrow in the air
// (systems/EnemyProjectileSystem.tsx). The point is at the origin and the arrow flies along +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LENGTH = 1.1;
const HEAD = 0.24;
/** How far behind the point the streak reaches. */
const STREAK = 4.4;

/** `geometry` in one colour, or in one at its front and another at its back. */
function tint(geometry: THREE.BufferGeometry, front: string, back = front) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const f = new THREE.Color(front), b = new THREE.Color(back), c = new THREE.Color();
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.lerpColors(b, f, (p.getZ(i) - min.z) / Math.max(1e-6, max.z - min.z)).toArray(color, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.deleteAttribute('uv');
  return g;
}

/** A skin over oval slices along the arrow, [z, half its width, half its thickness, how far off the line], its faces flat. */
function carved(slices: readonly (readonly [z: number, w: number, t: number, x?: number])[], sides: number) {
  const at: number[] = [], point = ([z, w, t, x = 0]: readonly [number, number, number, number?], i: number) => {
    const a = (i / sides) * Math.PI * 2;
    return [x + Math.cos(a) * w, Math.sin(a) * t, z] as const;
  };
  for (let k = 0; k + 1 < slices.length; k++) for (let i = 0; i < sides; i++) {
    const a = point(slices[k], i), b = point(slices[k], i + 1), c = point(slices[k + 1], i), d = point(slices[k + 1], i + 1);
    at.push(...a, ...c, ...b, ...b, ...c, ...d); // the slices go back, so this is the way round that faces out
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

/** A raven's feather, split where it has been shot before: strips from the quill out, seen from both sides. */
function vane(turn: number) {
  const N = 6, high = [0.02, 0.07, 0.092, 0.1, 0.086, 0.074, 0.03], at: number[] = [];
  for (let i = 0; i < N; i++) {
    const z0 = -LENGTH + 0.3 - i * 0.05, z1 = z0 - 0.05, split = i === 3 ? 0.012 : 0;
    const a = [0, 0.018, z0], b = [0, 0.018, z1], c = [0, 0.018 + high[i], z0 - 0.07 - split], d = [0, 0.018 + high[i + 1] - split, z1 - 0.07];
    at.push(...a, ...c, ...b, ...b, ...c, ...d, ...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return tint(g.rotateZ(turn), '#5a5f74', '#a8321e');
}

/** Bone knapped to a barbed leaf, bound with sinew to a stick that nobody straightened. */
export function arrowGeometry() {
  const head = tint(carved([[0, 0, 0], [-0.05, 0.026, 0.011], [-0.13, 0.05, 0.018], [-0.2, 0.062, 0.016], [-0.245, 0.074, 0.01], [-0.205, 0.03, 0.017], [-0.27, 0.017, 0.02]], 4), '#fff8e4', '#c2ab7c');
  const shaft = tint(carved([[-HEAD, 0.021, 0.021], [-0.42, 0.024, 0.023, 0.006], [-0.6, 0.022, 0.024, -0.005], [-0.8, 0.023, 0.022, 0.005], [-LENGTH + 0.03, 0.022, 0.022], [-LENGTH - 0.02, 0.026, 0.017], [-LENGTH - 0.03, 0, 0]], 6), '#9a7244', '#5c3b1e');
  const bound = [-0.265, -0.283, -0.301, -0.319, -0.79, -LENGTH + 0.02].map((z, i) => tint(carved([[z + 0.012, 0.022, 0.022], [z, 0.031, 0.031], [z - 0.012, 0.022, 0.022]], 6), i < 4 ? '#8a2f22' : '#d9c79c'));
  return mergeGeometries([head, shaft, ...bound, ...[0, 1, 2].map((i) => vane((i / 3) * Math.PI * 2))]);
}

/** Added to what is behind it, so where it is black it is not there. The soft disc across the head is what a player sees of
 *  an arrow that comes straight at them; from the side it is a line. */
export function streakGeometry() {
  const glint = new THREE.RingGeometry(0.001, 0.2, 14, 5).toNonIndexed();
  const p = glint.attributes.position, lit = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const e = Math.max(0, 1 - Math.hypot(p.getX(i), p.getY(i)) / 0.196) ** 3; lit.set([0.85 * e, 0.56 * e, 0.24 * e], i * 3); }
  glint.setAttribute('color', new THREE.BufferAttribute(lit, 3));
  glint.deleteAttribute('uv');
  const parts = [glint.translate(0, 0, -0.1)];
  // One ribbon, turned to the lens by whoever draws it, brightest along its middle and gone at its edges and its end. It begins at the feathers: round the shaft it made that a black bar.
  const at: number[] = [], hue: number[] = [], N = 10;
  const put = (x: number, k: number, lit: number) => { const e = (1 - k) ** 2.2; at.push(x, 0, -0.9 - k * (STREAK - 0.9)); hue.push(0.8 * e * lit, 0.57 * e ** 1.15 * lit, 0.3 * e ** 1.4 * lit); };
  const half = (k: number) => 0.052 * (1 - k) ** 0.8 * (0.45 + 0.9 * Math.sin(Math.min(1, k * 7) * Math.PI / 2));
  for (let i = 0; i < N; i++) {
    const k = (i / N) ** 1.4, q = ((i + 1) / N) ** 1.4;
    for (const s of [-1, 1]) { put(0, k, 1); put(s * half(k), k, 0); put(s * half(q), q, 0); put(0, k, 1); put(s * half(q), q, 0); put(0, q, 1); }
  }
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  ribbon.setAttribute('color', new THREE.Float32BufferAttribute(hue, 3));
  ribbon.computeVertexNormals();
  parts.push(ribbon);
  return mergeGeometries(parts);
}
