import { describe, it, expect, vi } from 'vitest';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';

const { isWebGPUSearch, isWebGLSearch, chooseWebGPU, chooseRenderer } = await import('./rendererBackend.js');
const { configureCreatedRenderer } = await import('./createdRenderer.js');

describe('the renderer flag', () => {
  it('is on only for renderer=webgpu, and off for everything else', () => {
    expect(isWebGPUSearch('?renderer=webgpu')).toBe(true);
    expect(isWebGPUSearch('?lookbook=1&renderer=webgpu')).toBe(true);
    expect(isWebGPUSearch('?renderer=webgpu&lookbook=1')).toBe(true);
    expect(isWebGPUSearch('')).toBe(false);
    expect(isWebGPUSearch(undefined)).toBe(false);
    expect(isWebGPUSearch('?renderer=webgl')).toBe(false);
    expect(isWebGPUSearch('?renderer=WebGPU')).toBe(false);
    expect(isWebGPUSearch('?renderer=webgpux')).toBe(false);
    expect(isWebGPUSearch('?xrenderer=webgpu')).toBe(false);
  });
});

describe('the default renderer', () => {
  const gpuWith = (adapter) => ({ requestAdapter: () => Promise.resolve(adapter) });
  const hardware = { info: { isFallbackAdapter: false } };

  it('is WebGPU where the browser gives a hardware adapter, and WebGL everywhere else', async () => {
    expect(await chooseWebGPU('', gpuWith(hardware))).toBe(true);
    expect(await chooseWebGPU('', gpuWith({ info: {} }))).toBe(true);
    expect(await chooseWebGPU('', undefined)).toBe(false);
    expect(await chooseWebGPU('', {})).toBe(false);
    expect(await chooseWebGPU('', gpuWith(null))).toBe(false);
    expect(await chooseWebGPU('', gpuWith({ info: { isFallbackAdapter: true } }))).toBe(false);
    expect(await chooseWebGPU('', gpuWith({ isFallbackAdapter: true }))).toBe(false);
    expect(await chooseWebGPU('', { requestAdapter: () => Promise.reject(new Error('blocked')) })).toBe(false);
  });

  it('goes on with WebGL when the adapter request outlasts its wait', async () => {
    const never = { requestAdapter: () => new Promise(() => {}) };
    expect(await chooseWebGPU('', never, 20)).toBe(false);
  });

  it('follows the query string over the adapter', async () => {
    expect(await chooseWebGPU('?renderer=webgl', gpuWith(hardware))).toBe(false);
    expect(await chooseWebGPU('?renderer=webgpu', undefined)).toBe(true);
    expect(isWebGLSearch('?lookbook=1&renderer=webgl')).toBe(true);
    expect(isWebGLSearch('?renderer=webglx')).toBe(false);
    expect(isWebGLSearch('?renderer=webgpu')).toBe(false);
  });
});

describe('the renderer\'s code', () => {
  const gpu = { requestAdapter: () => Promise.resolve({ info: { isFallbackAdapter: false } }) };

  it('that does not arrive leaves the world to WebGL, not to the crash screen', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await chooseRenderer('', gpu, () => Promise.resolve({}))).toBe(true);
    expect(await chooseRenderer('', gpu, () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))).toBe(false);
    expect(warned).toHaveBeenCalledOnce();
    warned.mockRestore();
  });

  it('is not asked for where WebGL draws', async () => {
    const load = vi.fn(() => Promise.resolve({}));
    expect(await chooseRenderer('?renderer=webgl', gpu, load)).toBe(false);
    expect(await chooseRenderer('', undefined, load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });
});

describe('the created renderer', () => {
  it('three keeps no second buffer the size of the canvas under WebGPU, over what R3F asked of its renderer', () => {
    const gl = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {}, addEventListener() {} } });
    Object.assign(gl, { toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace });
    expect(gl.needsFrameBufferTarget, 'SETUP: three keeps none anyway').toBe(true);
    configureCreatedRenderer(gl);
    expect(gl.needsFrameBufferTarget).toBe(false);
  });

  it('a WebGLRenderer is left as R3F and the post chain set it', () => {
    const gl = { toneMapping: ACESFilmicToneMapping };
    configureCreatedRenderer(gl);
    expect(gl.toneMapping).toBe(ACESFilmicToneMapping);
  });
});
