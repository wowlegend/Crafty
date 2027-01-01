// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { fakeDevice } from '../_support/fakeCard.js';

// A card that took a lost one's place has none of the game's programs. Built in the first frame, one after the other, they kept a slow machine from drawing
// anything for half a minute. The real renderer runs here, on a card that draws nothing.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { device, canvas } = fakeDevice();
Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
const { WebGPURenderer, MeshStandardNodeMaterial } = await import('three/webgpu');
const { mountR3F } = await import('../gates/_r3f.jsx');
const { NodePostFX } = await import('../../src/render/nodePostFx.tsx');
const { restage } = await import('../../src/render/stagedDraws.ts');
const { bringGraphicsBack } = await import('../../src/render/graphicsBack.ts');
const { isAllNew } = await import('../../src/utils/turns.ts');
const { onDeviceLost } = await import('../../src/game/contextRecovery.ts');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');

it('the picture comes back once every program is built, off the page', async () => {
  const gl = new WebGPURenderer({ device, canvas, antialias: false });
  await gl.init();
  useGameStore.setState({ atTitle: false, gameStarted: true, worldDrawn: true, isSpawnChunkLoaded: true, qualityTier: 'med' });
  const view = await mountR3F(<NodePostFX withAmbient={false} />, { gl }), { scene } = view.three();
  for (let i = 0; i < 6; i++) scene.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new MeshStandardNodeMaterial({ roughness: i / 6, transparent: i > 3, alphaTest: i % 2 / 2 })), { name: 'a thing', frustumCulled: false }));
  const frame = async () => { await view.step(); await new Promise((r) => { setTimeout(r, 2); }); };
  for (let i = 0; i < 12; i++) await frame();
  const things = () => [...gl._objects._renderObjects ?? []].filter((o) => o.object.name === 'a thing').length;
  expect(things(), 'SETUP: the world is not drawn').toBeGreaterThan(0);

  const atOnce = vi.spyOn(device, 'createRenderPipeline'), offThePage = vi.spyOn(device, 'createRenderPipelineAsync');
  gl._isDeviceLost = true;
  let still = null, waited = 0;
  const back = onDeviceLost({ gl, getState: useGameStore.getState, reopen: () => bringGraphicsBack(gl, () => restage(gl)), raf: (fn) => { still = fn; } });
  for (let i = 0; i < 400 && useGameStore.getState().graphicsLost; i++) { if (isAllNew()) waited++; await frame(); still?.(); await Promise.resolve(); }
  expect(await back).toBe(true);
  expect([atOnce.mock.calls.length, isAllNew()]).toEqual([0, false]);
  expect(offThePage.mock.calls.length, 'the world, and the passes that its picture goes through').toBeGreaterThan(8);
  expect(waited).toBeGreaterThan(0);
  await frame();
  expect(atOnce).not.toHaveBeenCalled();
  expect(things()).toBeGreaterThan(0);
  await view.unmount();
});
