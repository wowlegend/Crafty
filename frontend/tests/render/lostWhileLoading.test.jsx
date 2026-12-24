// @vitest-environment jsdom
// The page asks for the card in its first line, seconds before the code that draws is here. A phone that is put away meanwhile loses it, and three then draws
// nothing for good: at every moment until the scene stands, there has to be another card, and the world on it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DataArrayTexture } from 'three';
import { fakeDevice } from '../_support/fakeCard.js';
import { whenDrawn } from '../_support/whenLoaded.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CylinderCollider: () => null, CuboidCollider: () => null, useRapier: () => ({}) }));

const { createWebGPURenderer, reopenWebGPU } = await import('../../src/render/webgpuRenderer.ts');
const { watchDeviceLoss } = await import('../../src/render/glDiagnostics.ts');
const { askAhead } = await import('../../src/render/askAhead.ts');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { packWith } = await import('../../src/render/packer.ts');
const { packArray } = await import('../../src/render/packPictures.ts');

const tick = () => new Promise((r) => { setTimeout(r, 0); });
/** A card that can be taken away, and one the browser gives to whoever asks after. */
let first, next, lose, canvas, requestAdapter, sight;
beforeEach(() => {
  ({ device: next } = fakeDevice());
  ({ device: first, canvas } = fakeDevice());
  first.lost = new Promise((r) => { lose = () => r({ reason: 'unknown', message: 'the page was put away' }); });
  requestAdapter = vi.fn(async () => ({ features: next.features, info: {}, requestDevice: async () => next }));
  Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter }, configurable: true });
  sight = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.__device = Promise.resolve(first);
});
afterEach(() => { vi.restoreAllMocks(); delete navigator.gpu; delete window.__device; delete window.__first; delete window.__programs; });

const renderer = () => createWebGPURenderer({ canvas }, { antialias: false });
/** GameScene's onCreated, which R3F calls once the scene stands. */
function sceneStands(gl) {
  const heard = { times: 0, back: null };
  watchDeviceLoss(gl, useGameStore, { lost: () => { heard.times += 1; heard.back = reopenWebGPU(gl); } });
  return heard;
}

it('a card that nobody took away is the one that draws, and no other is asked for', async () => {
  const gl = await renderer(), heard = sceneStands(gl);
  await tick();
  expect([gl.backend.device === first, heard.times, requestAdapter.mock.calls.length, '__device' in window]).toEqual([true, 0, 0, false]);
});

it('one lost before the code came is never drawn with: another is, asked for once the player looks at the page again', async () => {
  sight.mockReturnValue('hidden');
  lose();
  const made = renderer();
  await tick(); await tick();
  expect(requestAdapter, 'a page out of sight is given no card, and would settle for the old way of drawing').not.toHaveBeenCalled();
  sight.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  const gl = await made, heard = sceneStands(gl);
  await tick();
  expect([gl.backend.isWebGPUBackend, gl.backend.device === next, gl._isDeviceLost, heard.times]).toEqual([true, true, false, 0]);
});

it.each([
  // three listens for a loss, and then for the card's complaints: this is inside its init().
  ['while the renderer is made', () => Object.defineProperty(first, 'onuncapturederror', { set() { lose(); } }), () => {}],
  ['once it is made and before the scene stands', () => {}, () => lose()],
])('one lost %s is brought back as one lost in play is', async (_when, before, after) => {
  before();
  const gl = await renderer();
  after();
  await tick();
  expect(gl._isDeviceLost, 'the test took no card away').toBe(true);
  const heard = sceneStands(gl);
  expect(heard.times, 'nobody was told: the world is black for good').toBe(1);
  expect(await heard.back).toBe(true);
  expect([gl.backend.device === next, gl._isDeviceLost, heard.times]).toEqual([true, false, 1]);
});

it('the programs a lost card was building are asked of the one in its place, and nothing waits for the old', async () => {
  const program = ['createRenderPipelineAsync', { vertex: { module: { $: ['createShaderModule', { code: [0, 1] }] } } }];
  const list = { lines: ['land'], programs: [program], at: { low: [0], med: [0], high: [0] } };
  window.__first = Promise.resolve(list);
  window.__programs = async () => null;
  const never = vi.fn(() => new Promise(() => {})), built = {}, builds = vi.fn(async () => built);
  first.createRenderPipelineAsync = never;
  next.createRenderPipelineAsync = builds;
  next.createShaderModule = ({ code }) => ({ code });
  void askAhead();
  await whenDrawn(() => never.mock.calls.length, tick);
  lose();
  await whenDrawn(() => builds.mock.calls.length, tick);
  const gl = await renderer(), { device } = gl.backend;
  expect(device).toBe(next);
  expect(await device.createRenderPipelineAsync({ vertex: { module: device.createShaderModule({ code: 'land' }) } })).toBe(built);
  const lands = builds.mock.calls.filter(([{ vertex }]) => vertex?.module?.code === 'land');
  expect([lands.length, requestAdapter.mock.calls.length], 'built once, on one card').toEqual([1, 1]);
});

it('the ground\'s pictures wait for the card in its place, and are not kept plain, four times as large, on a phone that has just lost one', async () => {
  first.createComputePipelineAsync = async () => { throw new Error('the card is gone'); };
  const gl = await renderer();
  lose();
  await tick();
  const { back } = sceneStands(gl);
  packWith(gl);
  const ground = packArray(new DataArrayTexture(new Uint8Array(8 * 8 * 4), 8, 8, 1));
  await back;
  expect((await ground).isCompressedTexture).toBe(true);
});
