// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// WHAT A RANK PUTS ON AN AUTHORED BODY SITS ON THAT BODY. The pieces were laid out for the box mob, whose head stands two
// thirds of a metre over the sculpted husk's, so a crest hung in the air above it. The real models are read here, mounted
// through the real CharacterBody, and the pieces are measured in the world.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { CharacterBody, loadCharacter } = await import('../../src/render/CharacterBody.jsx');
const { wearDims } = await import('../../src/render/RankWear.tsx');
const { nametagY, rankStature } = await import('../../src/night/eliteLook.ts');
const { MOB_MODEL_URLS } = await import('../../src/render/characterModels.ts');
const { MOB_TYPES } = await import('../../src/game/mobTypes.ts');
const { makeCharacterInstance } = await import('../../src/render/characterInstance.js');

const TYPES = Object.keys(MOB_MODEL_URLS).filter((t) => !MOB_TYPES[t].passive);
const gltf = {};
beforeAll(async () => { for (const t of TYPES) ({ gltf: gltf[t] } = await loadCharacter(MOB_MODEL_URLS[t])); });

const bodyMesh = (t) => makeCharacterInstance(gltf[t]).meshes.find((m) => m.part === 'body').mesh;
const mount = async (type, elite) => {
  const entity = { type, elite, color: '#445544', health: 10, position: new THREE.Vector3() };
  const h = await mountR3F(<CharacterBody gltf={gltf[type]} outline={false} entity={entity} />);
  await h.step(1);
  const { scene } = h.three();
  scene.updateMatrixWorld(true);
  const worn = [];
  scene.traverse((o) => { if (/^rank-/.test(o.name)) worn.push(o); });
  return { h, scene, worn };
};
const SHARD = 24; // an octahedron's corners, eight faces of three
const BOX = 36;
/** Each piece of `mesh` as the box it fills in the body's rest frame. */
const pieces = (mesh, body, size) => {
  const rest = body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === mesh.parent.name)].clone().invert();
  const at = mesh.geometry.getAttribute('position'), v = new THREE.Vector3(), out = [];
  for (let i = 0; i < at.count; i++) {
    if (i % size === 0) out.push(new THREE.Box3());
    out.at(-1).expandByPoint(v.fromBufferAttribute(at, i).applyMatrix4(rest));
  }
  return out;
};

describe('a rank on an authored body', () => {
  it('every sculpted hostile has a head and a chest to wear it on', () => {
    expect(TYPES.length).toBeGreaterThanOrEqual(7);
    for (const t of TYPES) {
      const d = wearDims(bodyMesh(t));
      expect(d, t).not.toBe(null);
      expect(d.headW, t).toBeGreaterThan(0.1);
      expect(d.headW, t).toBeLessThan(1.4);
    }
  });

  for (const [rank, tone, count, size] of [['ember', 'ember', 3, SHARD], ['blood', 'blood', 3, SHARD], ['bloodlord', 'blood', 7, SHARD]]) {
    it(`${rank}: every piece of the crest hangs from the skull, seated on it, turns with it, and is one draw`, async () => {
      for (const t of TYPES) {
        const { h, scene, worn } = await mount(t, rank);
        const head = scene.getObjectByName('head'), crest = worn.filter((o) => o.parent === head), body = bodyMesh(t), d = wearDims(body);
        expect(crest.map((o) => o.name), `${t} ${rank}`).toEqual([`rank-${tone}`]);
        const each = pieces(crest[0], body, size);
        expect(each.length, `${t} ${rank}: pieces on the head`).toBe(count);
        for (const b of each) {
          expect(b.min.y, `${t} ${rank}: air under a piece`).toBeLessThan(d.headTop + 0.03);
          expect(b.min.y, `${t} ${rank}: a piece sunk to the eyes`).toBeGreaterThan(d.headTop - d.headW * 0.5);
          expect(b.max.y, `${t} ${rank}: a piece inside the head`).toBeGreaterThan(d.headTop);
        }
        const tip = new THREE.Vector3().fromBufferAttribute(crest[0].geometry.getAttribute('position'), 0);
        const at = crest[0].localToWorld(tip.clone());
        head.rotateZ(0.6);
        scene.updateMatrixWorld(true);
        expect(crest[0].localToWorld(tip.clone()).distanceTo(at), `${t}: it follows the head`).toBeGreaterThan(0.02);
        await h.unmount();
      }
    });
  }

  it('a captain carries its banner on its back, off the head', async () => {
    const { h, scene, worn } = await mount('emberhusk', 'captain');
    const body = bodyMesh('emberhusk');
    const banner = worn.filter((o) => o.parent === scene.getObjectByName('chest'));
    expect(banner.map((o) => o.name).sort(), 'the pole and the flag').toEqual(['rank-ember', 'rank-pole']);
    for (const o of banner) for (const b of pieces(o, body, BOX)) expect(b.max.z).toBeLessThan(wearDims(body).chestBack);
    await h.unmount();
  });

  it('the nametag\'s bar clears the body and all it wears, at every rank', async () => {
    const BAR_HALF_M = 0.06; // render/Nametags.jsx: a unit plane scaled to 0.12 m, centred on the tag's anchor
    for (const t of TYPES) for (const rank of [null, 'ember', 'captain', 'blood', 'bloodlord']) {
      const { h, scene, worn } = await mount(t, rank), body = bodyMesh(t);
      const { scale, position } = rankStature(rank);
      body.geometry.computeBoundingBox();
      const tops = worn.flatMap((o) => pieces(o, body, o.geometry.getAttribute('position').count)).map((b) => b.max.y);
      const top = Math.max(body.geometry.boundingBox.max.y, ...tops) * scale + position[1];
      expect(scene.getObjectByName('character-body'), 'SETUP').toBeTruthy();
      expect(nametagY({ type: t, elite: rank }) - BAR_HALF_M, `${t} ${rank}: its top is ${top.toFixed(2)} m up`).toBeGreaterThan(top);
      await h.unmount();
    }
  });

  it('a lord walks in its mist; its followers and a plain one do not', async () => {
    for (const [rank, mist] of [['bloodlord', 1], ['blood', 0], [null, 0]]) {
      const { h, scene } = await mount('zombie', rank);
      let n = 0;
      scene.traverse((o) => { if (o.isInstancedMesh) n++; });
      expect(n, String(rank)).toBe(mist);
      await h.unmount();
    }
  });
});
