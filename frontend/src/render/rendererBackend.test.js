import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { findCard } from './rendererBackend.ts';
import { configureCreatedRenderer } from './createdRenderer.ts';

describe('whether a real graphics card draws', () => {
  const hardware = { info: { isFallbackAdapter: false } }, gpuWith = (adapter) => ({ requestAdapter: vi.fn(async () => adapter) });
  let page;
  /** What is found, and after how many milliseconds of the page's. */
  const found = async (gpu) => {
    const from = Date.now();
    let took;
    const card = findCard(gpu).finally(() => { took = Date.now() - from; });
    await vi.runAllTimersAsync();
    return [await card, took];
  };
  beforeEach(() => {
    vi.useFakeTimers();
    page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('window', {}); vi.stubGlobal('document', page);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('yes where the browser gives a hardware adapter, asked for once, and no everywhere else', async () => {
    const gpu = gpuWith(hardware);
    expect([await found(gpu), gpu.requestAdapter.mock.calls.length]).toEqual([[true, 0], 1]);
    expect(await found(gpuWith({ info: {} }))).toEqual([true, 0]);
    expect(await found(undefined)).toEqual([false, 0]);
    // One made of software stays that.
    expect(await found(gpuWith({ info: { isFallbackAdapter: true } }))).toEqual([false, 0]);
    expect(await found(gpuWith({ isFallbackAdapter: true }))).toEqual([false, 0]);
    expect((await found({ requestAdapter: () => Promise.reject(new Error('blocked')) }))[0]).toBe(false);
  });

  it('a browser whose graphics are starting again is asked for a few seconds before its player is told that it has none', async () => {
    const from = Date.now(), back = (ms) => ({ requestAdapter: async () => (Date.now() - from < ms ? null : hardware) });
    expect((await found(back(700)))[0]).toBe(true);
    const [none, took] = await found(gpuWith(null));
    expect(none).toBe(false);
    expect([took > 2500, took < 5000], `told after ${took} ms`).toEqual([true, true]);
  });

  it('goes on without one when two requests outlast their wait', async () => {
    const never = { requestAdapter: vi.fn(() => new Promise(() => {})) };
    expect(await found(never)).toEqual([false, 20_000]);
    expect(never.requestAdapter).toHaveBeenCalledTimes(2);
  });

  it('a page opened in the background, where a phone gives none, is not told that it has no card: it asks again once it is seen', async () => {
    page.visibilityState = 'hidden';
    const requestAdapter = vi.fn(async () => (page.visibilityState === 'visible' ? hardware : null)), told = vi.fn();
    void findCard({ requestAdapter }).then(told);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([told.mock.calls, requestAdapter.mock.calls.length]).toEqual([[], 1]);
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.runAllTimersAsync();
    expect([told.mock.calls, requestAdapter.mock.calls.length]).toEqual([[[true]], 2]);
  });
});

it('three keeps no second buffer the size of the canvas, over what R3F asked of its renderer', () => {
  const gl = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {}, addEventListener() {} } });
  Object.assign(gl, { toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace });
  expect(gl.needsFrameBufferTarget, 'SETUP: three keeps none anyway').toBe(true);
  configureCreatedRenderer(gl);
  expect(gl.needsFrameBufferTarget).toBe(false);
});
