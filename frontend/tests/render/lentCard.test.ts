// @vitest-environment jsdom
// The iPhone's check (tests/phone) plays on a card that is lent to a Safari with none. For six days it was never lent, and the check saw nothing but the
// note that says so: that Safari has WebGPU, and answers that there is no card.
import { afterEach, expect, it } from 'vitest';
import { fakeDevice, lendFakeCard } from '../_support/fakeCard.js';
import { handOut } from '../../src/render/askAhead.ts';
import { findCard } from '../../src/render/rendererBackend.ts';
import { watchDeviceLoss } from '../../src/render/glDiagnostics.ts';
import { createWebGPURenderer, reopenWebGPU } from '../../src/render/webgpuRenderer.ts';

const real = HTMLCanvasElement.prototype.getContext;
afterEach(() => { HTMLCanvasElement.prototype.getContext = real; Reflect.deleteProperty(navigator, 'gpu'); delete window.__device; });

it.each([['no WebGPU', undefined], ['WebGPU and no card', { requestAdapter: async () => null, getPreferredCanvasFormat: () => 'bgra8unorm' }]])('a browser with %s draws on the card it is lent', async (_, gpu) => {
  if (gpu) Object.defineProperty(navigator, 'gpu', { value: gpu, configurable: true });
  lendFakeCard(fakeDevice);
  window.__device = navigator.gpu.requestAdapter().then((card) => card!.requestDevice()); // as index.html asks
  expect(await findCard(navigator.gpu)).toBe(true);
  const canvas = document.createElement('canvas'), gl = await createWebGPURenderer({ canvas }, {});
  expect((gl.backend as unknown as { device: GPUDevice }).device).toBe(await (await navigator.gpu.requestAdapter())!.requestDevice());
});

it('the lent card makes things still when what was asked for ahead has been handed out', async () => {
  lendFakeCard(fakeDevice);
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
  handOut(device, 'bgra8unorm').over();
  expect(['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout', 'createRenderPipelineAsync', 'createRenderPipeline'].filter((how) => typeof device[how as 'createShaderModule'] !== 'function')).toEqual([]);
});

it('the lent card can be taken back as Safari does it, and another is lent', async () => {
  lendFakeCard(fakeDevice);
  const gl = await createWebGPURenderer({ canvas: document.createElement('canvas') }, {}), on = () => (gl.backend as unknown as { device: GPUDevice }).device, first = on();
  const back = new Promise<boolean>((ok) => { watchDeviceLoss(gl as never, () => ok(reopenWebGPU(gl))); });
  (window as unknown as { __takeCardBack(): void }).__takeCardBack();
  expect(await back).toBe(true);
  expect(on()).not.toBe(first);
});
