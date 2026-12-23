import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { modelCollider, wallCollider, inWall, inStone, LAND_ONLY } from './structureColliders.js';
import { castRayNearest } from './buildRay.js';

beforeAll(() => RAPIER.init());

describe('landmarks and houses are solid to the player, and not ground', () => {
  let world;
  beforeEach(() => {
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, 9.5, 0)); // land, its top at 10
  });
  const down = (x, z, groups) => {
    const hit = world.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, groups);
    return hit && 300 - hit.timeOfImpact;
  };
  const turnedBox = new THREE.BoxGeometry(6, 4, 1).translate(3, 2, 0);

  it('a model is solid where it is drawn, its turn included, and under it the ground is still the land', () => {
    modelCollider(world, RAPIER, turnedBox, [20, 10, -8], 0.7);
    world.step();
    const drawn = new THREE.Object3D();
    drawn.position.set(20, 10, -8);
    drawn.rotation.set(0, 0.7, 0);
    drawn.updateMatrixWorld();
    const tip = new THREE.Vector3(5.5, 0, 0).applyMatrix4(drawn.matrixWorld);
    expect(down(tip.x, tip.z)).toBeCloseTo(14, 3);
    expect(down(tip.x, tip.z, LAND_ONLY)).toBeCloseTo(10, 3);
    const ray = new RAPIER.Ray({ x: tip.x, y: 300, z: tip.z }, { x: 0, y: -1, z: 0 });
    expect(300 - castRayNearest(world, ray, 400, undefined, undefined, undefined, undefined, LAND_ONLY).timeOfImpact).toBeCloseTo(10, 3);
    // A player stood inside it is known to be, and one beside, over or before it is not.
    const at = (x, y, z) => { const p = new THREE.Vector3(x, y, z).applyMatrix4(drawn.matrixWorld); return inStone(turnedBox, [20, 10, -8], 0.7, p); };
    expect(at(5.5, 1, 0.1)).toBe(true);
    expect([at(5.5, 5, 0.1), at(5.5, 1, 0.9), at(-0.5, 1, 0)]).toEqual([false, false, false]);
  });
  it('a wall is where its box is, and says who stands in it', () => {
    const w = { p: new THREE.Vector3(5, 11, 5), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6), half: [3, 1, 0.2] };
    wallCollider(world, RAPIER, w);
    world.step();
    const end = new THREE.Vector3(2.5, 0, 0).applyQuaternion(w.q).add(w.p);
    expect(down(end.x, end.z)).toBeCloseTo(12, 3);
    expect(inWall(w, end)).toBe(true);
    expect(inWall(w, new THREE.Vector3(0, 0, 1.2).applyQuaternion(w.q).add(w.p))).toBe(false);
  });
});
