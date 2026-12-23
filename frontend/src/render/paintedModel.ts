// An authored, vertex-painted model (scripts/art/build-building.py) as the one geometry the game draws
// it with: the toon material reads its painted colour, so every part merges into one draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const WHITE = new THREE.Color(1, 1, 1);

/**
 * One geometry from a model's meshes, in the model's own space (its origin is its foot on the ground): position,
 * normal and colour only, so every part merges. A part with no vertex colour takes its material's colour, so it is not drawn white.
 */
export function mergePaintedGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((node) => {
    const o = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material & { color?: THREE.Color }>;
    if (!o.isMesh || !o.geometry) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal').clone());
    else g.computeVertexNormals();
    const n = g.getAttribute('position').count;
    const colour = new Float32Array(n * 3);
    const c = src.getAttribute('color');
    const base = (o.material && o.material.color) || WHITE;
    for (let i = 0; i < n; i++) {
      colour[i * 3] = c ? c.getX(i) : base.r;
      colour[i * 3 + 1] = c ? c.getY(i) : base.g;
      colour[i * 3 + 2] = c ? c.getZ(i) : base.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.applyMatrix4(o.matrixWorld);
    parts.push(g);
  });
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  return merged;
}
