import { expect, test } from 'vitest';
import * as THREE from 'three';
import { weld } from './weld.ts';
import { rockShape } from '../missions/rocks.ts';

const at = (g: THREE.BufferGeometry, name: string) => { const a = g.getAttribute(name), i = g.index; return Array.from({ length: i?.count ?? a.count }, (_, k) => { const v = i ? i.getX(k) : k; return new THREE.Vector3(a.getX(v), a.getY(v), a.itemSize > 2 ? a.getZ(v) : 0); }); };

test('a welded ball has the same triangles, in the same order, on a fifth of the corners', () => {
  const g = new THREE.SphereGeometry(2, 24, 16).toNonIndexed(), w = weld(g);
  expect(w.getAttribute('position').count).toBeLessThan(g.getAttribute('position').count / 4);
  for (const name of ['position', 'normal', 'uv']) { const now = at(w, name); at(g, name).forEach((v, k) => { expect(v.distanceTo(now[k]!)).toBeLessThan(2e-3); }); }
});
test('hard edges stay hard, and what has nothing to join is left as it is', () => {
  const flat = new THREE.IcosahedronGeometry(1, 0);
  expect(weld(flat)).toBe(flat);
  expect(weld(new THREE.BoxGeometry().toNonIndexed()).getAttribute('position').count).toBe(24);
});
test('a rough stone is worked out corner by corner once', () => { expect(rockShape(2).getAttribute('position').count).toBeLessThan(450); });
