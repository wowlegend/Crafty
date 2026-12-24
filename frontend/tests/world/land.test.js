import { describe, it, expect, beforeAll, vi } from 'vitest';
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
const make = (ground = nothing) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const land = createLand({ world, rapier: RAPIER, material: new THREE.MeshBasicMaterial(), placedCells: nothing, ground });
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

  it('out of reach becomes solid in two frames, its trees and then its ground, and a tree that fell between them is gone', () => {
    const { world, land } = make(), far = { cx: 2, cz: 0 }, whole = slab(10, { cx: 2, treeShape: slab(20) });
    const show2 = (meshData) => land.show({ '2_0': { ...far, meshData } }), many = () => world.colliders.len();
    land.firm(0, 0);
    show2(whole);
    const seen = [many()];
    for (let i = 0; i < 2; i++) { land.firm(0, 0); seen.push(many()); }
    show2({ ...whole, treeShape: null });
    seen.push(many());
    for (let i = 0; i < 3; i++) { land.firm(0, 0); seen.push(many()); }
    expect(seen).toEqual([0, 0, 1, 0, 0, 1, 1]);
  });

  it('in another light keeps its body and its floors, and one whose tree fell keeps the land and lets go of the tree', () => {
    const ground = { setChunk: vi.fn(), dropChunk: () => {} }, { world, land } = make(ground), trunk = slab(20), first = slab(10, { treeShape: trunk });
    show(land, first);
    const solids = () => world.colliders.getAll().map((c) => c.handle), stood = solids();
    const lit = { ...first, ao: new Float32Array(4).fill(260), colors: new Float32Array(12).fill(7) };
    show(land, lit);
    expect([solids(), ground.setChunk.mock.calls.length]).toEqual([stood, 1]);
    const at = land.mesh.chunks.get('1_0').vertex, { aAO, color, position } = land.mesh.geometry.attributes;
    expect([aAO.array[at], color.array[at * 3], position.array[at * 3 + 1]]).toEqual([260, 7, 10]);
    show(land, { ...lit, treeShape: null });
    expect([solids(), ground.setChunk.mock.calls.length, ground.setChunk.mock.lastCall[2].treeShape]).toEqual([[stood[1]], 2, null]);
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
