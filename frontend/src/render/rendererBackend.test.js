import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { cardAgain, findCard } from './rendererBackend.ts';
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

  it('a page that is told no for good learns from a frame, which is a page of its own, that the next one would have a card', async () => {
    const frame = { remove: vi.fn(), contentWindow: { navigator: { gpu: gpuWith(hardware) } } };
    Object.assign(page, { createElement: () => frame, documentElement: { append() {} } });
    expect(await cardAgain(gpuWith(null))).toBe(true);
    frame.contentWindow.navigator.gpu = gpuWith(null);
    expect([await cardAgain(gpuWith(null)), await cardAgain(gpuWith(hardware)), frame.remove.mock.calls.length]).toEqual([false, true, 2]);
  });

  it('goes on without one when two requests outlast their wait', async () => {
    const never = { requestAdapter: vi.fn(() => new Promise(() => {})) };
    expect(await found(never)).toEqual([false, 20_000]);
    expect(never.requestAdapter).toHaveBeenCalledTimes(2);
  });

  it('a page opened in the background, where a phone gives none, has its card and the device its programs are asked of once it is seen', async () => {
    const device = { lost: new Promise(() => {}) }, card = { ...hardware, features: new Set(), requestDevice: vi.fn(async () => device) };
    const requestAdapter = vi.fn(async () => (page.visibilityState === 'visible' ? card : null));
    page.visibilityState = 'hidden';
    vi.stubGlobal('navigator', { gpu: { requestAdapter } });
    // The page's first line (index.html).
    window.__card = requestAdapter();
    window.__device = window.__card.then((a) => a?.requestDevice());
    vi.resetModules();
    const { livingDevice } = await import('./pageDevice.ts'), { cardFound } = await import('./rendererBackend.ts');
    const got = vi.fn();
    void cardFound.then(got);
    const ahead = livingDevice().then((d) => { got(d); return d; });
    await vi.advanceTimersByTimeAsync(60_000);
    expect([got.mock.calls.length, requestAdapter.mock.calls.length], 'told of no card before anybody looked').toEqual([0, 1]);
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.runAllTimersAsync();
    expect([await cardFound, await ahead, await livingDevice()]).toEqual([true, device, device]);
    expect(card.requestDevice, 'one card for all who come').toHaveBeenCalledTimes(1);
  });
});

it('three keeps no second buffer the size of the canvas, over what R3F asked of its renderer', () => {
  const gl = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {}, addEventListener() {} } });
  Object.assign(gl, { toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace });
  expect(gl.needsFrameBufferTarget, 'SETUP: three keeps none anyway').toBe(true);
  configureCreatedRenderer(gl);
  expect(gl.needsFrameBufferTarget).toBe(false);
});
