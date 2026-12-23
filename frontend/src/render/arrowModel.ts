// arrowModel.ts: what an archer's arrow looks like: a shaft, a pale head and three feathers, and behind it a streak that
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

export function arrowGeometry() {
  const head = tint(new THREE.ConeGeometry(0.075, HEAD, 4).rotateX(Math.PI / 2).translate(0, 0, -HEAD / 2), '#fff6df', '#b9b4a6');
  const shaft = tint(new THREE.CylinderGeometry(0.026, 0.026, LENGTH - HEAD, 5).rotateX(Math.PI / 2).translate(0, 0, -HEAD - (LENGTH - HEAD) / 2), '#8a6236', '#6b4724');
  const feathers = [0, 1, 2].map((i) => {
    // A swept vane, seen from both sides.
    const vane = new THREE.BufferGeometry();
    const at = [0, 0.018, -LENGTH + 0.26, 0, 0.1, -LENGTH + 0.02, 0, 0.018, -LENGTH + 0.02, 0, 0.1, -LENGTH + 0.02, 0, 0.1, -LENGTH - 0.06, 0, 0.018, -LENGTH + 0.02];
    const both = [...at];
    for (let t = 0; t < at.length; t += 9) both.push(...at.slice(t, t + 3), ...at.slice(t + 6, t + 9), ...at.slice(t + 3, t + 6));
    vane.setAttribute('position', new THREE.Float32BufferAttribute(both, 3));
    vane.computeVertexNormals();
    return tint(vane.rotateZ((i / 3) * Math.PI * 2), '#e9dfc8', '#c9402e');
  });
  return mergeGeometries([head, shaft, ...feathers]);
}

/** Added to what is behind it, so where it is black it is not there. The soft disc across the head is what a player sees of
 *  an arrow that comes straight at them; from the side it is a line. */
export function streakGeometry() {
  const glint = new THREE.CircleGeometry(0.2, 12).toNonIndexed();
  const p = glint.attributes.position, lit = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i)) < 0.01) lit.set([0.85, 0.56, 0.24], i * 3);
  glint.setAttribute('color', new THREE.BufferAttribute(lit, 3));
  glint.deleteAttribute('uv');
  const parts = [glint.translate(0, 0, -0.1)];
  for (const turn of [0, Math.PI / 2]) {
    const blade = new THREE.BufferGeometry();
    const w = 0.075, a = -0.2;
    blade.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, a, w, 0, a, 0, 0, -STREAK], 3));
    blade.computeVertexNormals();
    parts.push(tint(blade.rotateZ(turn + Math.PI / 4), '#e8c48a', '#000000'));
  }
  return mergeGeometries(parts);
}
