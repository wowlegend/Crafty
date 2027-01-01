// rocks.ts: the rough stones that the missions' places are furnished with (pieces.tsx).
import * as THREE from 'three';
import { weld } from '../render/weld.ts';
import { stocked } from './stock.ts';

/** Noise from three waves: the same lumps on every screen. */
const lump = (x: number, y: number, z: number, k: number) => Math.sin(x * 2.3 + k) * Math.sin(y * 2.9 + k * 1.7) * Math.sin(z * 2.6 - k)
  + 0.45 * Math.sin(x * 5.9 - k) * Math.sin(y * 5.1 + k) * Math.sin(z * 6.3 + k * 2);

/** A rough stone about a metre across its middle; `seed` picks which of a few. */
export const rockShape = (seed: number, rough = 0.16) => rock(seed, rough)();
export const rock = (seed: number, rough = 0.16) => stocked(`rock ${seed} ${rough}`, () => {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.getAttribute('position');
  const v = new THREE.Vector3(), cut = new THREE.Vector3();
  const planes = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4 + seed * 1.3, y = 1 - (2 * (i + 0.5)) / 9;
    return { n: cut.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)).clone(), d: 0.78 + 0.12 * Math.sin(seed * 3.1 + i * 1.9) };
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Broken faces first, then the weather on them.
    for (const { n, d } of planes) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.85); }
    v.multiplyScalar(1 + rough * 0.5 * lump(v.x, v.y, v.z, seed));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Icosahedron corners are split: shade by a smooth normal found from the surface itself.
  const n = g.getAttribute('normal'), sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const s = sum.get(key(i + k)); if (s) s.add(b); else sum.set(key(i + k), b.clone()); }
  }
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)) as THREE.Vector3; a.copy(s).normalize(); n.setXYZ(i, a.x, a.y, a.z); }
  return weld(g);
});
