import { expect, it } from 'vitest';
import * as THREE from 'three';
import { skullFace } from './skull.ts';

const mesh = (cell: number, side: THREE.Side) => { const m = new THREE.Mesh(skullFace(cell), new THREE.MeshBasicMaterial({ side })); m.updateMatrixWorld(); return m; };
const cast = (m: THREE.Mesh, from: [number, number, number], to: [number, number, number]) => {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a);
  return new THREE.Raycaster(a, d.clone().normalize(), 0, d.length()).intersectObject(m)[0]?.distance ?? null;
};

it('from the crown of the rock the skull is seen before it is walked into, and the way through its mouth is clear', () => {
  const drawn = mesh(1, THREE.FrontSide), solid = mesh(1, THREE.DoubleSide);
  // The crown is 30 m over the sea and the forehead 34.8: eyes at 31.6, looking and walking out toward the water.
  for (let x = -9; x <= 9; x += 1.5) for (const y of [30.8, 31.6, 32.6]) {
    const seen = cast(drawn, [x, y, -8], [x, y, 14]), met = cast(solid, [x, y, -8], [x, y, 14]);
    expect(met, `${x} ${y}`).not.toBeNull();
    expect(seen, `${x} ${y}: the first thing met is one that is drawn`).toBeCloseTo(met!, 5);
    expect(met!, 'and it stands behind the forehead').toBeLessThan(11);
  }
  for (const x of [-2, 0, 2]) for (const y of [12.6, 14, 15.5]) expect(cast(solid, [x, y, 11], [x, y, -6]), `the passage at ${x} ${y}`).toBeNull();
});
