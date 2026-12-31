import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BREACH } from '../../../world/wreckShape.ts';
import { wreckWalls } from './wreckWalls.ts';

const { points, faces } = wreckWalls(), shape = new THREE.BufferGeometry();
shape.setAttribute('position', new THREE.BufferAttribute(points, 3)); shape.setIndex(new THREE.BufferAttribute(faces, 1));
const solid = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
const meets = (from: [number, number, number], way: [number, number, number], far: number) => new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...way), 0, far).intersectObject(solid)[0]?.distance ?? null;

// The wreck holds the first piece of the map: with a way in too narrow for a player, or no wall beside it, the story stops or is skipped.
describe("the wreck's walls", () => {
  it('let a player in through her side and nowhere beside it', () => {
    for (let x = -0.75; x <= 0.75; x += 0.25) for (let y = 0.15; y <= 2.1; y += 0.2) expect(meets([BREACH.x + x, y, -5], [0, 0, 1], 4.2), `a wall in the way at ${x}, ${y}`).toBeNull();
    for (const x of [-6, -4, -2, 2, 3.5, 6]) for (const y of [0.4, 1.2, 2]) expect(meets([BREACH.x + x, y, -5], [0, 0, 1], 4.2), `no wall at ${x}, ${y}`).not.toBeNull();
  });
  it('leave room to stand and fight in her hold', () => {
    for (const x of [-5, -3, 0, 2.5]) for (const z of [-1.9, -0.8, 0.4]) expect(meets([x, 0.2, z], [0, 1, 0], 9) ?? 9, `over ${x}, ${z}`).toBeGreaterThan(2);
  });
});
