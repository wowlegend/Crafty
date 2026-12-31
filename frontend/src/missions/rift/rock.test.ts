import * as THREE from 'three';
import { expect, it } from 'vitest';
import { receive } from '../../render/placeFile.ts';
import { weld } from '../../render/weld.ts';
import { islandGreen, islandUnder, riftShapes, underSolid } from './rock.ts';

it('goes in a message as it was made, and still knows which of its green is for every distance', () => {
  const { drift, ...sent } = structuredClone(riftShapes()), green = receive(sent.green), was = islandGreen();
  expect(green.userData.stay).toBe(was.userData.stay);
  expect(green.toNonIndexed().getAttribute('position').array).toEqual(weld(was).toNonIndexed().getAttribute('position').array);
  for (const g of [...Object.values(sent), ...drift.flatMap((d) => [d.stone, d.green])]) expect(g.attributes.position!.array.length).toBeGreaterThan(0);
});

it('is as solid from below as it looks', () => {
  // How far down each goes over one point, from what a line straight up meets first.
  const lowest = (g: THREE.BufferGeometry) => { const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.updateMatrixWorld();
    return (x: number, z: number) => new THREE.Raycaster(new THREE.Vector3(x, -60, z), new THREE.Vector3(0, 1, 0)).intersectObject(mesh)[0]?.point.y ?? 0; };
  const seen = lowest(islandUnder()), solid = lowest(underSolid()), off: number[] = [];
  for (let x = -18.3; x < 19; x += 3.1) for (let z = -18.3; z < 19; z += 3.1) if (Math.hypot(x, z) < 19) off.push(Math.abs(seen(x, z) - solid(x, z)));
  expect(off.toSorted((a, b) => a - b)[Math.floor(off.length * 0.9)]).toBeLessThan(2.5);
}, 20000);
