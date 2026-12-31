// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// WHAT ANSWERS A PLAYER IS SEEN ON WHOEVER HAS IT. A trait changes what works on a monster, and what it bears is all that says so.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { TraitLook } = await import('../../src/render/TraitLook.tsx');
const { TRAIT } = await import('../../src/render/rankGear.ts');
const { TRAITS, TRAIT_ON, AFFIXES } = await import('../../src/game/traits.ts');
beforeAll(async () => { await TRAIT.fetch(); });

const mount = async (tag) => {
  const entity = { health: 10, position: new THREE.Vector3(), rotation: 0, ...tag };
  const h = await mountR3F(<TraitLook entity={entity} />);
  await h.step(3);
  const { scene } = h.three(), meshes = [];
  scene.updateMatrixWorld(true);
  scene.traverseVisible((o) => { if (o.isMesh) meshes.push(o); });
  return { h, entity, meshes };
};

describe('what a trait looks like', () => {
  for (const trait of TRAITS) for (const type of TRAIT_ON[trait]) {
    it(`${trait} on a ${type}: one thing, as big as a child sees from across a fight, over the grass`, async () => {
      const { h, meshes } = await mount({ type, trait });
      expect(meshes.length).toBe(1);
      const box = new THREE.Box3().setFromObject(meshes[0], true), size = box.getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.55);
      expect(box.max.y, 'its top, over the feet at -0.45').toBeGreaterThan(0.4);
      await h.unmount();
    });
  }
  it('a gate that broke is gone, and one that is marked stands in a ring', async () => {
    const { h, entity, meshes } = await mount({ type: 'zombie', trait: 'ward' });
    entity.trait = undefined;
    await h.step(1);
    let seen = 0;
    h.three().scene.traverseVisible((o) => { if (o.isMesh) seen++; });
    expect([meshes.length, seen]).toEqual([1, 0]);
    await h.unmount();
    for (const affix of AFFIXES) { const m = await mount({ type: 'zombie', affix }); expect(m.meshes.length, affix).toBe(1); await m.h.unmount(); }
  });
});
