// The landmark models as the game loads them (render/LandmarkModels.jsx): each design has its file, a full and a simple
// version of one shape, and a solid the player bumps into that keeps its middle open for the chest.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { LANDMARK_DESIGNS } from '../../src/world/landmarkDesigns.js';
import { growRuin } from '../../src/render/trees/ruins.ts';
import { isRuin } from '../../src/render/trees/ruinsHere.ts';
import { loadPlace, placeLoader } from '../../src/render/placeModels.js';

const read = (kind) => loadPlace(kind, () => {
  const b = readFileSync(resolve(process.cwd(), `src/render/models/landmark-${kind}.glb`));
  return placeLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
});

describe.each(Object.entries(LANDMARK_DESIGNS))('%s', (kind, d) => {
  it('is what its row says, near and far, and open in the middle', async () => {
    const { near, far, solid } = await read(kind);
    for (const g of [near, far, solid]) g.computeBoundingBox();
    // Near, what grows on it is grown by the game, and the simple one has leaves of its own.
    const top = Math.max(near.boundingBox.max.y, isRuin(kind) ? growRuin(kind, 0, 2).height : 0);
    expect(top).toBeGreaterThan(d.top * 0.85);
    expect(top).toBeLessThan(d.top * 1.15);
    expect(Math.abs(far.boundingBox.max.y - top), 'the simple one is another height').toBeLessThan(d.top * 0.08);
    expect(near.index.count / 3).toBeLessThan(18000);
    expect(far.index.count / 3).toBeLessThan(1750);
    // A chest stands in the middle, and the player before it: nothing solid between a metre and three over the floor.
    const mesh = new THREE.Mesh(solid, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    for (let a = 0; a < 12; a++) {
      const dir = new THREE.Vector3(Math.cos((a * Math.PI) / 6), 0, Math.sin((a * Math.PI) / 6));
      for (const y of [1.7, 2.4]) {
        ray.set(new THREE.Vector3(0, y, 0), dir);
        const hit = ray.intersectObject(mesh)[0];
        expect(hit ? hit.distance : 99, `a wall ${y} m up toward ${a * 30} degrees`).toBeGreaterThan(1.9);
      }
    }
  });
});
