import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { solidBoxes, createLandmarkColliders, modelCollider, LAND_ONLY } from './structureColliders.js';
import { makeMobGroundProbe } from './mobFloorProbe.js';
import { castRayNearest } from './buildRay.js';
import { landmarkAt } from './shrines.js';

beforeAll(() => RAPIER.init());

const sites = (type) => {
  for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const s = landmarkAt(i, j);
    if (s && s.type === type) return s;
  }
  throw new Error('no such landmark in this world');
};

describe('towers, arches and buildings are solid to the player, and not ground', () => {
  let world;
  beforeEach(() => {
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, 9.5, 0)); // land, its top at 10
  });
  const down = (x, z, groups) => {
    const hit = world.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, groups);
    return hit && 300 - hit.timeOfImpact;
  };

  it('an arch is stood on by a body, and under it the ground is still the land', () => {
    const s = sites(1);
    const c = createLandmarkColliders(world, RAPIER);
    c.at({ x: s.worldX + 30, y: 60, z: s.worldZ });
    world.step();
    const top = Math.max(...solidBoxes(s).map((b) => b.y + b.hy));
    expect(down(s.worldX, s.worldZ)).toBeCloseTo(top, 3);
    expect(down(s.worldX, s.worldZ, LAND_ONLY)).toBeCloseTo(10, 3);
    expect(makeMobGroundProbe(RAPIER, world)(s.worldX, s.worldZ)).toBeCloseTo(10, 3);
    const ray = new RAPIER.Ray({ x: s.worldX, y: 300, z: s.worldZ }, { x: 0, y: -1, z: 0 });
    expect(300 - castRayNearest(world, ray, 400, undefined, undefined, undefined, undefined, LAND_ONLY).timeOfImpact).toBeCloseTo(10, 3);
    c.at({ x: s.worldX + 3000, y: 60, z: s.worldZ + 3000 });
    world.step();
    expect(down(s.worldX, s.worldZ)).toBeCloseTo(10, 3);
  });
  it('a shrine is open where its trial is fought, and closed above', () => {
    const s = sites(0);
    const low = Math.min(...solidBoxes(s).map((b) => b.y - b.hy));
    expect(low).toBeGreaterThanOrEqual(s.surfaceY + 4);
  });
  it('stone never closes on a player who stands in it, and does once they step out', () => {
    const s = sites(1);
    const c = createLandmarkColliders(world, RAPIER);
    c.at({ x: s.worldX - 5, y: s.surfaceY + 2, z: s.worldZ });
    expect(world.colliders.len()).toBe(1);
    c.at({ x: s.worldX - 5, y: s.surfaceY + 2, z: s.worldZ + 6 });
    expect(world.colliders.len()).toBeGreaterThan(1);
  });
  it('a building is solid where it is drawn, its turn included', () => {
    const g = new THREE.BoxGeometry(6, 4, 1).translate(3, 2, 0);
    modelCollider(world, RAPIER, g, [20, 10, -8], 0.7);
    world.step();
    const drawn = new THREE.Object3D();
    drawn.position.set(20, 10, -8);
    drawn.rotation.set(0, 0.7, 0);
    drawn.updateMatrixWorld();
    const tip = new THREE.Vector3(5.5, 0, 0).applyMatrix4(drawn.matrixWorld);
    expect(down(tip.x, tip.z)).toBeCloseTo(14, 3);
  });
});
