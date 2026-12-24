// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';
import { fakeDevice } from '../_support/fakeCard.js';
import { shaderFaults } from '../e2e/_boot.js';

// WHAT GOES OUT OF SIGHT LEAVES THE CARD. WebGPURenderer keeps a record of each thing it has drawn, with its buffers and all the
// thing itself holds, until the thing, or its material, says it is disposed. A material here is shared for the whole visit, so
// every stone walked past and every elite that died stayed for good, and a phone ends a page that only grows. The real renderer
// runs here on a card that draws nothing.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/CoverProps.tsx', () => ({ CoverProps: () => null }));
vi.mock('../../src/render/sward/SwardView.tsx', () => ({ SwardView: () => null, swardShows: () => false }));
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CylinderCollider: () => null, CuboidCollider: () => null, useRapier: () => ({}) }));
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { CharacterBody, loadCharacter } = await import('../../src/render/CharacterBody.tsx');
const { MOB_MODEL_URLS, loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { BeastBody } = await import('../../src/render/BeastBody.tsx');
const { BEASTS } = await import('../../src/render/beastForms.ts');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { WebGPURenderer, MeshStandardNodeMaterial } = await import('three/webgpu');

let renderer, husk;
beforeAll(async () => {
  husk = await loadCharacter(MOB_MODEL_URLS.zombie);
  await loadCharacterModel(BEASTS.ice.url); // before there is a card, or its pictures are packed for one
  const { device, canvas } = fakeDevice();
  Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
  renderer = new WebGPURenderer({ device, canvas, antialias: false });
  await renderer.init();
  renderer.shadowMap.enabled = true;
});
const kept = () => [...renderer._objects._renderObjects].map((o) => o.object.name || o.object.type);
const camera = new THREE.PerspectiveCamera(60, 1.3, 0.1, 100);
camera.position.set(0, 3, 14);

/** Puts one after another on stage, draws it and takes it away; how many records and pictures (a body's bones are one) of each are left over once the first is gone. */
async function passes(one, n = 3) {
  const root = await mountR3F(<group name="stage" />, { webgpu: true }), { scene } = root.three();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.position.set(3, 9, 5);
  scene.add(sun, new THREE.AmbientLight());
  let before = 0, most = 0, pictures = 0;
  for (let i = 0; i <= n; i++) {
    await act(async () => { root.render(<group name="stage">{one(i)}</group>); });
    await root.step(2);
    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    most = Math.max(most, kept().length - before);
    await act(async () => { root.render(<group name="stage" />); });
    await root.step(1);
    await new Promise((r) => setTimeout(r, 20)); // React Three Fiber disposes when the page is idle
    renderer.render(scene, camera);
    if (i === 0) { before = kept().length; pictures = renderer.info.memory.textures; }
  }
  expect(most, 'it was drawn').toBeGreaterThan(0);
  return [(kept().length - before) / n, (renderer.info.memory.textures - pictures) / n];
}

// The specs that look for a shader no card takes once looked for words that only the renderer before this one wrote, and passed any.
it('a shader that the card refuses is said in words that the play specs look for', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {}), { device } = renderer.backend, answer = device.popErrorScope;
  device.popErrorScope = async () => ({ message: 'no' });
  try {
    renderer.render(new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), new MeshStandardNodeMaterial({ name: 'the sea' }))), camera);
    await new Promise((r) => setTimeout(r));
    expect(shaderFaults(said.mock.calls.map((a) => a.join(' '))).join()).toMatch(/the sea/);
  } finally { device.popErrorScope = answer; said.mockRestore(); }
});

describe('what the card keeps of a thing that is gone', () => {
  it('a broken stone walked past', async () => {
    const { Seal } = await import('../../src/missions/mend/Seal.tsx');
    const place = { id: 'fire', x: 0, y: 0, z: 0, yaw: 0 };
    expect(await passes((i) => <Seal key={i} place={place} age={() => -1} />)).toEqual([0, 0]);
  }, 60_000);

  it('a monster that died, a plain one and one of the blood moon', async () => {
    for (const elite of [undefined, 'blood']) {
      const mob = (i) => <CharacterBody key={i} gltf={husk.gltf} motion={husk.motion} outline={false} entity={{ id: i, type: 'zombie', elite, position: new THREE.Vector3(), health: 5 }} />;
      expect(await passes(mob), elite ?? 'plain').toEqual([0, 0]);
    }
  }, 60_000);

  it('a beast\'s shape that was put off', async () => {
    const read = () => ({ deed: { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 }, side: 0, flash: 0 });
    expect(await passes((i) => <BeastBody key={i} own element="ice" read={read} />)).toEqual([0, 0]);
  }, 60_000);

  it('the grass of a quality that was left', async () => {
    const { default: GroundCover } = await import('../../src/render/GroundCover.tsx');
    const before = useGameStore.getState().qualityTier, blades = () => kept().filter((name) => /^grass-/.test(name)).length;
    useGameStore.setState({ qualityTier: 'low' });
    const root = await mountR3F(<GroundCover />, { webgpu: true }), { scene } = root.three();
    const draw = async () => {
      await root.step(2);
      await new Promise((r) => setTimeout(r, 20));
      scene.traverse((o) => { if (/^grass-/.test(o.name)) { o.visible = true; o.geometry.instanceCount = 1; } }); // no land is loaded here to show any
      scene.updateMatrixWorld(true);
      renderer.render(scene, camera);
    };
    await draw();
    const one = blades();
    expect(one).toBeGreaterThan(0);
    for (const tier of ['med', 'low', 'med', 'low']) { await act(async () => { useGameStore.setState({ qualityTier: tier }); }); await draw(); }
    expect(blades()).toBe(one);
    await root.unmount();
    useGameStore.setState({ qualityTier: before });
  }, 60_000);

  it('a tree that was felled and carried off', async () => {
    const { createFelling } = await import('../../src/render/trees/felling.ts');
    const scene = new THREE.Scene(), wood = new MeshStandardNodeMaterial(); // the forest's one material
    const grown = { place: new Float32Array(15), look: new Uint8Array(16 * 40), index: new Uint32Array([0, 1, 2]) };
    const felling = createFelling({
      grownOf: () => [grown], add: (m) => scene.add(m), remove: (m) => scene.remove(m),
      one: () => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), wood), { share() {} }),
      around: { ground: () => 0, crack() {}, land() {}, shed() {}, taker: () => null, taken() {} },
    });
    const felled = () => kept().filter((name) => /^felled/.test(name)).length;
    felling.fell({ x: 0, y: 0, z: 0, kind: 0, seed: 7, source: 'player' }, 1, 0);
    felling.step(0.05);
    renderer.render(scene, camera);
    expect(felled()).toBeGreaterThan(0);
    for (let i = 0; i < 400 && felling.count; i++) { felling.step(0.05); renderer.render(scene, camera); }
    expect(felling.count).toBe(0);
    expect(felled()).toBe(0);
  });
});
