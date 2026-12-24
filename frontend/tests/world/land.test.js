import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createLand } from '../../src/world/land.js';
import { loadedChunkSet } from '../../src/world/loadedChunks.js';

beforeAll(() => RAPIER.init());

const nothing = new Proxy({}, { get: () => () => {} });
/** One flat quad over the chunk, `y` up. */
const slab = (y, more) => ({
  cx: 1, cz: 0, positions: new Float32Array([0, y, 0, 0, y, 16, 16, y, 16, 16, y, 0]), normals: new Float32Array(12), uvs: new Float32Array(8),
  colors: new Float32Array(12), ao: new Float32Array(4), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), surfaceIndexCount: 6, drawnIndexCount: 6, sphere: [8, y, 8, 12], ...more,
});
const make = () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const land = createLand({ world, rapier: RAPIER, material: new THREE.MeshBasicMaterial(), placedCells: nothing, ground: nothing });
  const floorAt = (x, z) => { const hit = world.castRay(new RAPIER.Ray({ x, y: 100, z }, { x: 0, y: -1, z: 0 }), 200, true); return hit && 100 - hit.timeOfImpact; };
  return { world, land, floorAt };
};
const show = (land, meshData) => land.show(meshData ? { '1_0': { cx: 1, cz: 0, meshData } } : {});

describe('a chunk of land', () => {
  it('is solid where it is drawn, and gone everywhere when it goes', () => {
    const { world, land, floorAt } = make();
    show(land, slab(10));
    world.step();
    expect(floorAt(24, 8)).toBeCloseTo(10);
    expect(loadedChunkSet().has('1_0')).toBe(true);
    show(land, null);
    world.step();
    expect([floorAt(24, 8), world.colliders.len(), land.mesh.chunks.size, loadedChunkSet().has('1_0')]).toEqual([null, 0, 0, false]);
  });

  it('holds the player on the very frame an edit replaces it, before the next physics step', () => {
    const { world, land, floorAt } = make();
    show(land, slab(10));
    world.step();
    show(land, slab(9));
    expect(floorAt(24, 8)).toBeCloseTo(9);
  });

  it('is solid at once only within reach; the rest follows on frames that land nothing, the nearest first', () => {
    const { world, land } = make();
    const at = (cx) => ({ cx, cz: 0, meshData: slab(10, { cx }) });
    const chunks = Object.fromEntries([0, 1, 2, 3].map((cx) => [`${cx}_0`, at(cx)]));
    land.firm(0, 0);
    land.show(chunks);
    const solid = () => world.colliders.getAll().map((c) => c.translation().x / 16).sort();
    expect(solid()).toEqual([0, 1]);
    land.firm(0, 0); // the frame that landed them
    expect(solid()).toEqual([0, 1]);
    land.firm(0, 0);
    expect(solid()).toEqual([0, 1, 2]);
    land.firm(2, 0); // the player got there first
    expect(solid()).toEqual([0, 1, 2, 3]);
    land.show({});
    expect(solid()).toEqual([]);
  });

  it('keeps its body when only its meadow changed, and can be put away after the physics world is', () => {
    const { world, land } = make();
    const first = slab(10);
    show(land, first);
    const handle = world.colliders.getAll()[0].handle;
    show(land, { ...first });
    expect(world.colliders.getAll().map((c) => c.handle)).toEqual([handle]);
    land.dispose();
    expect(world.colliders.len()).toBe(0);
  });
});
