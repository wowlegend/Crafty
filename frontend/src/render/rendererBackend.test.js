import { describe, it, expect } from 'vitest';
import { ACESFilmicToneMapping, NeutralToneMapping } from 'three';

const { isWebGPUSearch, configureCreatedRenderer } = await import('./rendererBackend.js');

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
