import { BufferGeometry, Mesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Rod } from './rod.ts';

it.each([[0, null], [0.6, new Vector3(0, -1, 4)], [-0.3, new Vector3(2, 0, 1)]])('the line leaves from where the cane ends, bent by %s', (by, pull) => {
  const rod = new Rod(undefined, 1.8);
  rod.bend(by, pull, 0);
  const p = (rod.group.children[0] as Mesh<BufferGeometry>).geometry.getAttribute('position'), v = new Vector3();
  let nearest = Infinity;
  for (let i = 0; i < p.count; i++) nearest = Math.min(nearest, v.fromBufferAttribute(p, i).distanceTo(rod.tip));
  expect(nearest).toBeLessThan(0.02);
  rod.dispose();
});
