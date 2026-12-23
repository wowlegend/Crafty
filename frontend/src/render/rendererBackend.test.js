import { describe, it, expect } from 'vitest';
import { ACESFilmicToneMapping, NeutralToneMapping } from 'three';

const { isWebGPUSearch, isWebGLSearch, chooseWebGPU } = await import('./rendererBackend.js');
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

describe('the created renderer', () => {
  it('a WebGPURenderer tone maps with Neutral, over the ACESFilmic R3F wrote, since the post chain is not mounted', () => {
    const gl = { isWebGPURenderer: true, toneMapping: ACESFilmicToneMapping };
    configureCreatedRenderer(gl);
    expect(gl.toneMapping).toBe(NeutralToneMapping);
  });

  it('a WebGLRenderer is left as R3F and the post chain set it', () => {
    const gl = { toneMapping: ACESFilmicToneMapping };
    configureCreatedRenderer(gl);
    expect(gl.toneMapping).toBe(ACESFilmicToneMapping);
  });
});
