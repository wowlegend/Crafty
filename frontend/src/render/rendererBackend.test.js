import { describe, it, expect } from 'vitest';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { hasCard, isWebGLSearch } from './rendererBackend.ts';
import { configureCreatedRenderer } from './createdRenderer.ts';

describe('whether a real graphics card draws', () => {
  const gpuWith = (adapter) => ({ requestAdapter: () => Promise.resolve(adapter) });
  const hardware = { info: { isFallbackAdapter: false } };

  it('yes where the browser gives a hardware adapter, and no everywhere else', async () => {
    expect(await hasCard('', gpuWith(hardware))).toBe(true);
    expect(await hasCard('', gpuWith({ info: {} }))).toBe(true);
    expect(await hasCard('', undefined)).toBe(false);
    expect(await hasCard('', {})).toBe(false);
    expect(await hasCard('', gpuWith(null))).toBe(false);
    expect(await hasCard('', gpuWith({ info: { isFallbackAdapter: true } }))).toBe(false);
    expect(await hasCard('', gpuWith({ isFallbackAdapter: true }))).toBe(false);
    expect(await hasCard('', { requestAdapter: () => Promise.reject(new Error('blocked')) })).toBe(false);
  });

  it('goes on without one when the adapter request outlasts its wait', async () => {
    const never = { requestAdapter: () => new Promise(() => {}) };
    expect(await hasCard('', never, 20)).toBe(false);
  });

  it('is left aside where the address asks for the stand-in', async () => {
    expect(await hasCard('?renderer=webgl', gpuWith(hardware))).toBe(false);
    expect(isWebGLSearch('?lookbook=1&renderer=webgl')).toBe(true);
    expect(isWebGLSearch('?renderer=webglx')).toBe(false);
    expect(isWebGLSearch(undefined)).toBe(false);
  });
});

it('three keeps no second buffer the size of the canvas, over what R3F asked of its renderer', () => {
  const gl = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {}, addEventListener() {} } });
  Object.assign(gl, { toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace });
  expect(gl.needsFrameBufferTarget, 'SETUP: three keeps none anyway').toBe(true);
  configureCreatedRenderer(gl);
  expect(gl.needsFrameBufferTarget).toBe(false);
});
