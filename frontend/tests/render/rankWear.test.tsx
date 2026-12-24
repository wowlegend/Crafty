// @vitest-environment jsdom
import { flatBonesOf } from '../../src/render/flatBones.ts';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';

// WHAT A RANK PUTS ON AN AUTHORED BODY SITS ON THAT BODY. The pieces were laid out for the box mob, whose head stands two
// thirds of a metre over the sculpted husk's, so a crest hung in the air above it. The real models are read here, mounted
// through the real CharacterBody, and the pieces are measured in the world.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { buildNodeMesh } = await import('../gates/_nodeBuild.js');
const { setMoteMaterialFactory } = await import('../../src/render/moteMaterial.ts');
const { createMistNodeMaterial, createMoteNodeMaterial } = await import('../../src/render/moteNodeMaterial.ts');
const { LordMist } = await import('../../src/render/LordMist.tsx');
const { CharacterBody, loadCharacter } = await import('../../src/render/CharacterBody.jsx');
const { wearDims } = await import('../../src/render/RankWear.tsx');
const { nametagY, rankStature } = await import('../../src/night/eliteLook.js');
const { MOB_MODEL_URLS } = await import('../../src/render/characterModels.js');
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
  return { h, scene, worn, entity };
};
/** The bone a worn mesh follows. */
const on = (o) => o.name.split('-')[1];
/** Whether the renderer gets to it: it stops at the first hidden parent. */
const drawn = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const SHARD = 24; // an octahedron's corners, eight faces of three
const BOX = 36;
/** Each piece of `mesh` as the box it fills in the body's rest frame. */
const pieces = (mesh, body, size) => {
  const rest = body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === on(mesh))].clone().invert();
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
    it(`${rank}: every piece of the crest is seated on the skull, drawn, turns with it, and is one draw`, async () => {
      for (const t of TYPES) {
        const { h, scene, worn } = await mount(t, rank);
        const head = scene.getObjectByName('head'), crest = worn.filter((o) => on(o) === 'head'), body = bodyMesh(t), d = wearDims(body);
        expect(crest.map((o) => o.name), `${t} ${rank}`).toEqual([`rank-head-${tone}`]);
        expect(crest.every(drawn), `${t} ${rank}: it hangs under something hidden, and is never drawn`).toBe(true);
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
        flatBonesOf(scene.getObjectByProperty('isSkinnedMesh', true).skeleton).place(null, 0);
        scene.updateMatrixWorld(true);
        expect(crest[0].localToWorld(tip.clone()).distanceTo(at), `${t}: it follows the head`).toBeGreaterThan(0.02);
        await h.unmount();
      }
    });
  }

  it('a captain carries its banner on its back, off the head', async () => {
    const { h, worn } = await mount('emberhusk', 'captain');
    const body = bodyMesh('emberhusk');
    const banner = worn.filter((o) => on(o) === 'chest');
    expect(banner.map((o) => o.name).sort(), 'the pole and the flag').toEqual(['rank-chest-ember', 'rank-chest-pole']);
    expect(banner.every(drawn), 'the banner is hidden').toBe(true);
    for (const o of banner) for (const b of pieces(o, body, BOX)) expect(b.max.z).toBeLessThan(wearDims(body).chestBack);
    await h.unmount();
  });

  it('the nametag stands just over the body and all it wears, at every rank, and no lower than a player\'s eyes', async () => {
    const BAR_HALF_M = 0.06; // render/Nametags.jsx: a unit plane scaled to 0.12 m, centred on the tag's anchor
    for (const t of TYPES) for (const rank of [null, 'ember', 'captain', 'blood', 'bloodlord']) {
      const { h, scene, worn, entity } = await mount(t, rank), body = bodyMesh(t);
      const { scale, position } = rankStature(rank);
      body.geometry.computeBoundingBox();
      const tops = worn.flatMap((o) => pieces(o, body, o.geometry.getAttribute('position').count)).map((b) => b.max.y);
      const top = Math.max(body.geometry.boundingBox.max.y, ...tops) * scale + position[1];
      expect(scene.getObjectByName('character-body'), 'SETUP').toBeTruthy();
      const bar = nametagY(entity) - BAR_HALF_M;
      expect(bar, `${t} ${rank}: its top is ${top.toFixed(2)} m up`).toBeGreaterThan(top);
      expect(bar, `${t} ${rank}: its top is ${top.toFixed(2)} m up`).toBeLessThan(Math.max(1.1, top + 0.3));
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

// The fireflies' material hangs each light over the map of the ground at its own place in the world. The mist's places are the lord's own, so in
// that material it hung as a knot of lights twenty metres over the lord's head.
it("under WebGPU a blood lord's mist lies where its seeds say, and asks no map of the ground", async () => {
  setMoteMaterialFactory(createMoteNodeMaterial, createMistNodeMaterial);
  const h = await mountR3F(<LordMist entity={{ dyingUntil: null } as never} />);
  await h.step(1);
  const mist = h.three().scene.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
  const mesh = new W.InstancedMesh(mist.geometry, mist.material as W.Material, 24), scene = new W.Scene();
  mesh.frustumCulled = false;
  scene.add(mesh);
  const { vertex, logged } = await buildNodeMesh(W.WGSLNodeBuilder, mesh, scene);
  expect(logged).toEqual([]);
  expect(vertex).toMatch(/aSeed/);
  expect(vertex).not.toMatch(/texture(Load|Sample)/);
  await h.unmount();
});
