// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// WHAT A RANK PUTS ON AN AUTHORED BODY SITS ON THAT BODY. The boxes were laid out for the box mob, whose head stands two
// thirds of a metre over the sculpted husk's, so a crest hung in the air above it. The real models are read here, mounted
// through the real CharacterBody, and the pieces are measured in the world.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { CharacterBody, loadCharacter } = await import('../../src/render/CharacterBody.jsx');
const { wearDims } = await import('../../src/render/RankWear.jsx');
const { MOB_MODEL_URLS } = await import('../../src/render/characterModels.js');
const { MOB_TYPES } = await import('../../src/game/mobTypes.js');
const { makeCharacterInstance } = await import('../../src/render/characterInstance.js');

const TYPES = Object.keys(MOB_MODEL_URLS).filter((t) => !MOB_TYPES[t].passive);
const gltf = {};
beforeAll(async () => { for (const t of TYPES) ({ gltf: gltf[t] } = await loadCharacter(MOB_MODEL_URLS[t])); });

const bodyMesh = (t) => makeCharacterInstance(gltf[t]).meshes.find((m) => m.part === 'body').mesh;

describe('a rank on an authored body', () => {
  it('every sculpted hostile has a head and a chest to wear it on', () => {
    expect(TYPES.length).toBeGreaterThanOrEqual(5);
    for (const t of TYPES) {
      const d = wearDims(bodyMesh(t));
      expect(d, t).not.toBe(null);
      expect(d.headW, t).toBeGreaterThan(0.2);
      expect(d.headW, t).toBeLessThan(1.2);
      expect(d.chestTop, t).toBeGreaterThan(0.4);
    }
  });

  for (const [rank, count] of [['ember', 3], ['blood', 3], ['bloodlord', 7]]) {
    it(`${rank}: every piece of the crest hangs from the skull, seated on it, and turns with it`, async () => {
      for (const t of TYPES) {
        const entity = { type: t, elite: rank, color: '#445544', health: 10, position: new THREE.Vector3() };
        const h = await mountR3F(<CharacterBody gltf={gltf[t]} outline={false} entity={entity} />);
        await h.step(1);
        const root = h.three().scene;
        root.updateMatrixWorld(true);
        const head = root.getObjectByName('head');
        const worn = [];
        head.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) worn.push(o); });
        expect(worn.length, `${t} ${rank}: pieces on the head`).toBe(count);
        const d = wearDims(bodyMesh(t));
        for (const o of worn) {
          // In the head's own rest frame, whatever pose the idle clip holds it in.
          const low = o.position.y - (o.geometry.type === 'OctahedronGeometry' ? o.scale.y : o.geometry.parameters.height) / 2;
          expect(low, `${t} ${rank}: air under a piece`).toBeLessThan(d.bodyH + d.headH + 0.03);
          expect(low, `${t} ${rank}: a piece sunk to the eyes`).toBeGreaterThan(d.bodyH + d.headH * 0.4);
        }
        const at = worn[0].getWorldPosition(new THREE.Vector3());
        head.rotateZ(0.6);
        root.updateMatrixWorld(true);
        expect(worn[0].getWorldPosition(new THREE.Vector3()).distanceTo(at), `${t}: it follows the head`).toBeGreaterThan(0.05);
        await h.unmount();
      }
    });
  }

  it('a captain carries its banner on its back, off the head', async () => {
    const entity = { type: 'emberhusk', elite: 'captain', color: '#445544', health: 10, position: new THREE.Vector3() };
    const h = await mountR3F(<CharacterBody gltf={gltf.emberhusk} outline={false} entity={entity} />);
    const chest = h.three().scene.getObjectByName('chest');
    const own = chest.children.flatMap((c) => c.children).filter((o) => o.isMesh);
    expect(own.length, 'the pole and the flag').toBe(2);
    for (const o of own) expect(o.position.z).toBeLessThan(wearDims(bodyMesh('emberhusk')).chestBack);
    await h.unmount();
  });
});
