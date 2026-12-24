import { expect, it } from 'vitest';
import * as THREE from 'three';
import { face, skullShapes, solid as walked } from './skull.ts';
import { makeShapesAhead } from '../pieces.tsx';

const mesh = (side: THREE.Side) => { const m = new THREE.Mesh(walked.whole(), new THREE.MeshBasicMaterial({ side })); m.updateMatrixWorld(); return m; };
const cast = (m: THREE.Mesh, from: [number, number, number], to: [number, number, number]) => {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a);
  return new THREE.Raycaster(a, d.clone().normalize(), 0, d.length()).intersectObject(m)[0]?.distance ?? null;
};

it('is made a little at a time before anybody is near, and once', async () => {
  const idle: (() => void)[] = [];
  makeShapesAhead(skullShapes, () => new Promise((go) => { idle.push(go); }));
  let slices = 0;
  while (idle.length) { idle.shift()!(); slices++; await new Promise((go) => { setTimeout(go); }); }
  expect(slices, 'whole, it stops the game for a third of a second').toBeGreaterThan(150);
  expect([face.slice(), walked.slice()], 'nothing is left for whoever comes near').toEqual([true, true]);
  const g = face.whole();
  expect(face.whole()).toBe(g);
  expect(g.index!.count).toBeGreaterThan(50000);
});

it('from the crown of the rock the skull is seen before it is walked into, and the way through its mouth is clear', () => {
  const drawn = mesh(THREE.FrontSide), solid = mesh(THREE.DoubleSide);
  // The crown is 30 m over the sea and the forehead 34.8: eyes at 31.6, looking and walking out toward the water.
  for (let x = -9; x <= 9; x += 1.5) for (const y of [30.8, 31.6, 32.6]) {
    const seen = cast(drawn, [x, y, -8], [x, y, 14]), met = cast(solid, [x, y, -8], [x, y, 14]);
    expect(met, `${x} ${y}`).not.toBeNull();
    expect(seen, `${x} ${y}: the first thing met is one that is drawn`).toBeCloseTo(met!, 5);
    expect(met!, 'and it stands behind the forehead').toBeLessThan(11);
  }
  for (const x of [-2, 0, 2]) for (const y of [12.6, 14, 15.5]) expect(cast(solid, [x, y, 11], [x, y, -6]), `the passage at ${x} ${y}`).toBeNull();
});
