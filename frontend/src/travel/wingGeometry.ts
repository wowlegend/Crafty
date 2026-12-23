// wingGeometry.js: the wing (wingShape.js) as a mesh's geometry, and the ripple in its cloth.
import * as THREE from 'three';
import { buildWing } from './wingShape.ts';

export function wingGeometry() {
  const w = buildWing();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(w.positions, 3));
  g.setAttribute('color', new THREE.BufferAttribute(w.colors, 3));
  g.setIndex(new THREE.BufferAttribute(w.index, 1));
  g.computeVertexNormals();
  g.userData.rest = w.positions.slice();
  g.userData.sway = w.sway;
  return g;
}

/** Ripple the cloth, `gust` its strength. */
export function rippleWing(g: THREE.BufferGeometry, time: number, gust: number) {
  const p = g.getAttribute('position').array, r = g.userData.rest, s = g.userData.sway;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === 0) continue;
    const x = r[i * 3], z = r[i * 3 + 2];
    p[i * 3 + 1] = r[i * 3 + 1] + s[i] * gust * (Math.sin(time * 17 + x * 3.1 - z * 5) * 0.045 + Math.sin(time * 29 - x * 5.3) * 0.02);
  }
  g.getAttribute('position').needsUpdate = true;
}
