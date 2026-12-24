import { expect, test } from 'vitest';
import * as THREE from 'three';
import { grow } from './villageGreen.ts';
import { drawFor } from './villageGeometry.ts';
import { mergeVillage } from './villageLaid.ts';

/** A stone slab, a ball that marks a bloom and a leaf's four corners, as the models have them. */
function model() {
  const p: number[] = [], n: number[] = [], c: number[] = [], fx: number[] = [], index: number[] = [];
  const add = (g: THREE.BufferGeometry, layer: number, wind: number) => {
    const o = p.length / 3, a = g.getAttribute('position'), b = g.getAttribute('normal');
    for (let i = 0; i < a.count; i++) { p.push(a.getX(i), a.getY(i), a.getZ(i)); n.push(b.getX(i), b.getY(i), b.getZ(i)); c.push(200, 120, 90, 255); fx.push(layer, 0, wind, 0); }
    for (let i = 0; i < (g.index?.count ?? a.count); i++) index.push(o + (g.index ? g.index.getX(i) : i));
  };
  add(new THREE.BoxGeometry(1, 0.2, 1), 2, 0);
  add(new THREE.IcosahedronGeometry(0.06, 0).translate(0, 0.5, 0), 15, 41);
  add(new THREE.PlaneGeometry(0.1, 0.1).rotateX(-1.2).translate(0, 0.3, 0), 15, 31);
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', p, 3], ['normal', n, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c), 4, true));
  g.setAttribute('fx', new THREE.BufferAttribute(new Uint8Array(fx), 4, true));
  return g.setIndex(index);
}
const heights = (g: THREE.BufferGeometry, from: number, to: number) => { const p = g.getAttribute('position'); return Array.from({ length: to - from }, (_, i) => p.getY(g.index!.getX(from + i))); };

test('close by a plant is drawn as it has grown and never with its mark; from far off the mark alone stands for it', () => {
  const own = model(), g = mergeVillage([{ geometry: grow('flowers', own), matrix: new THREE.Matrix4() }, { geometry: own, matrix: new THREE.Matrix4().makeTranslation(9, 0, 0) }], [], { p: new THREE.Vector3(), reach: 0, power: 0 });
  drawFor(g, 500);
  expect(g.drawRange.count).toBe(own.index!.count * 2); // both as they were
  drawFor(g, 1);
  const { start } = g.drawRange, near = g.index!.count - start;
  expect(start).toBe(20 * 3 + 2 * 3); // the ball and the leaf
  expect(near).toBeGreaterThan(own.index!.count * 2);
  expect(Math.max(...heights(g, start, g.index!.count))).toBeLessThan(0.9);
});

test('what has nothing growing on it stays as it is', () => {
  const stone = new THREE.BoxGeometry(1, 1, 1);
  stone.setAttribute('fx', new THREE.BufferAttribute(new Uint8Array(stone.getAttribute('position').count * 4).fill(2), 4, true));
  stone.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(stone.getAttribute('position').count * 4), 4, true));
  expect(grow('bench', stone)).toBe(stone);
});
