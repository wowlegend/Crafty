import { describe, it, expect, vi } from 'vitest';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { findCard, hasCard } from './rendererBackend.ts';
import { configureCreatedRenderer } from './createdRenderer.ts';

describe('whether a real graphics card draws', () => {
  const gpuWith = (adapter) => ({ requestAdapter: () => Promise.resolve(adapter) });
  const hardware = { info: { isFallbackAdapter: false } };

  it('yes where the browser gives a hardware adapter, and no everywhere else', async () => {
    expect(await hasCard(gpuWith(hardware))).toBe(true);
    expect(await hasCard(gpuWith({ info: {} }))).toBe(true);
    expect(await hasCard(undefined)).toBe(false);
    expect(await hasCard({})).toBe(false);
    expect(await hasCard(gpuWith(null))).toBe(false);
    expect(await hasCard(gpuWith({ info: { isFallbackAdapter: true } }))).toBe(false);
    expect(await hasCard(gpuWith({ isFallbackAdapter: true }))).toBe(false);
    expect(await hasCard({ requestAdapter: () => Promise.reject(new Error('blocked')) })).toBe(false);
  });

  it('goes on without one when the adapter request outlasts its wait', async () => {
    const never = { requestAdapter: () => new Promise(() => {}) };
    expect(await hasCard(never, 20)).toBe(false);
  });

  it('a page opened in the background, where a phone gives none, is not told that it has no card: it asks again once it is seen', async () => {
    const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' }), asked = vi.fn(async () => (page.visibilityState === 'visible' ? hardware : null));
    vi.stubGlobal('window', {}); vi.stubGlobal('document', page);
    try {
      let found = null;
      const answer = findCard({ requestAdapter: asked }).then((f) => { found = f; });
      await new Promise((r) => { setTimeout(r, 0); });
      expect([found, asked.mock.calls.length]).toEqual([null, 1]);
      page.visibilityState = 'visible';
      page.dispatchEvent(new Event('visibilitychange'));
      await answer;
      expect([found, asked.mock.calls.length]).toEqual([true, 2]);
      expect(await findCard({ requestAdapter: async () => null })).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
});

it('three keeps no second buffer the size of the canvas, over what R3F asked of its renderer', () => {
  const gl = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {}, addEventListener() {} } });
  Object.assign(gl, { toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace });
  expect(gl.needsFrameBufferTarget, 'SETUP: three keeps none anyway').toBe(true);
  configureCreatedRenderer(gl);
  expect(gl.needsFrameBufferTarget).toBe(false);
});
