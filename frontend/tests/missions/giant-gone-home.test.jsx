// @vitest-environment jsdom
// The giant's body is a hundred megabytes: whoever has sailed away from it has it no more, on a card that was lost meanwhile too, and
// whoever comes back finds it there.
import { Blob } from 'node:buffer';
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { fakeDevice } from '../_support/fakeCard.js';
import { whenDrawn } from '../_support/whenLoaded.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ useRapier: () => ({}) }));
vi.mock('../../src/missions/giant/fxArt.ts', async (real) => ({ ...await real(), paintAhead: () => false }));
class Unpacked { width = 4; height = 4; close() {} }
vi.stubGlobal('createImageBitmap', async () => new Unpacked());
const asked = vi.fn(async (url) => new Response(readFileSync(`src/missions/giant/model/${basename(String(url)).split('?')[0]}`)));
vi.stubGlobal('fetch', asked);
vi.stubGlobal('Blob', Blob); // jsdom's own cannot be unzipped
const { mountR3F } = await import('../gates/_r3f.jsx');
const { WebGPURenderer } = await import('three/webgpu');
const { installPictureLoader } = await import('../../src/render/pictureLoader.ts');
const { installLetGo } = await import('../../src/render/letGo.ts');
const { bringGraphicsBack } = await import('../../src/render/graphicsBack.ts');
const { GiantFar } = await import('../../src/missions/giant/scene.tsx');
const { makeRig } = await import('../../src/missions/giant/rig.ts');
const { makePose } = await import('../../src/missions/giant/moves.ts');
installPictureLoader();

const run = {
  site: () => ({ x: 0, z: 0, y: 28, floor: 28 }), fight: () => null, record: () => ({}), attached: () => false, step() {}, into: () => 0, colliders: () => null, broken: () => 0, jolt: () => 0,
  hollow: () => false, chestAt: () => ({ x: 0, y: 16, z: 0 }), mapped: () => false, tier: () => 0, swell: [], pose: makePose(), rig: makeRig(), onWin() {}, attach: () => () => {},
};

it('is brought to the device once its map is found, far from it, so that who sails without a line meets it too', async () => {
  const { useGameStore } = await import('../../src/store/useGameStore'), root = await mountR3F(<GiantFar run={run} />, { webgpu: true });
  root.three().camera.position.set(3000, 40, 0);
  await root.step(80);
  expect(asked).not.toHaveBeenCalled();
  useGameStore.setState((s) => ({ missions: { ...s.missions, maps: { seen: true } } }));
  await root.step(80);
  expect(new Set(asked.mock.calls.map(([url]) => basename(String(url)).split('?')[0]))).toEqual(new Set(readdirSync('src/missions/giant/model')));
  expect(asked).toHaveBeenCalledTimes(11);
  asked.mockClear();
  await root.unmount();
}, 20_000);

it('is given back once the player is far, and is there again when they return', async () => {
  Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
  const { device, canvas, live } = fakeDevice(), renderer = new WebGPURenderer({ device, canvas, antialias: false });
  const dress = () => installLetGo(renderer.backend);
  await renderer.init();
  dress();
  renderer.shadowMap.enabled = true;
  const root = await mountR3F(<GiantFar run={run} />, { webgpu: true }), { scene, camera } = root.three(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  scene.add(sun);
  const frame = async () => { await root.step(8); scene.updateMatrixWorld(true); renderer.render(scene, camera); };
  const held = () => [...renderer._objects._renderObjects].filter((o) => o.object.name.startsWith('giant')).length;
  const there = () => scene.getObjectByName('giant'), pictures = () => [...live.textures].filter((t) => t.width === 4 || t.width === 20).length;
  const go = async (off) => { camera.position.set(off, 40, 0); camera.lookAt(0, 30, 0); };

  go(1300);
  await frame();
  const bare = pictures();
  for (const lost of [false, true]) {
    go(200);
    await whenDrawn(() => there() && held() > 4 && pictures() >= bare + 10, frame);
    const shapes = new Set(), gone = new Set();
    there().traverse((o) => { if (o.isMesh) { shapes.add(o.name); o.geometry.addEventListener('dispose', () => gone.add(o.name)); } });
    if (lost) {
      live.textures.clear();
      expect(await bringGraphicsBack(renderer, dress)).toBe(true);
      await whenDrawn(() => held() > 4 && pictures() >= 10, frame);
    }
    go(1300);
    await whenDrawn(() => !there() && gone.size, frame);
    for (let i = 0; i < 6; i++) await frame();
    expect(gone).toEqual(shapes);
    expect(held(), 'what the card drew of it').toBe(0);
    expect(pictures(), 'its pictures and its bones').toBe(lost ? 0 : bare);
  }
  expect(asked.mock.calls.filter(([url]) => /giant\.glb/.test(url)), 'asked for once a visit').toHaveLength(2);
  await root.unmount();
}, 20_000);
