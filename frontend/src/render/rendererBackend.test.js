import { describe, it, expect, vi } from 'vitest';
import { ACESFilmicToneMapping, NeutralToneMapping } from 'three';

const built = [];
vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    constructor(params) {
      this.params = params;
      this.isWebGPURenderer = true;
      this.ready = false;
      built.push(this);
    }
    async init() {
      // A macrotask, as a real adapter request is: a microtask would settle before an un-awaited return does.
      await new Promise((r) => setTimeout(r, 0));
      this.ready = true;
      return this;
    }
  },
}));

const { rendererFromSearch, createWebGPURenderer, configureCreatedRenderer } = await import('./rendererBackend.js');

describe('the renderer flag', () => {
  it('reads webgpu only for renderer=webgpu, and webgl for everything else', () => {
    expect(rendererFromSearch('?renderer=webgpu')).toBe('webgpu');
    expect(rendererFromSearch('?lookbook=1&renderer=webgpu')).toBe('webgpu');
    expect(rendererFromSearch('')).toBe('webgl');
    expect(rendererFromSearch(undefined)).toBe('webgl');
    expect(rendererFromSearch('?renderer=webgl')).toBe('webgl');
    expect(rendererFromSearch('?renderer=WebGPU')).toBe('webgl');
    expect(rendererFromSearch('?renderer=webgpux')).toBe('webgl');
  });
});

describe('the WebGPU renderer factory', () => {
  it("returns three's WebGPURenderer only once init() has finished, with R3F's defaults and the game's options", async () => {
    const canvas = { tag: 'canvas' };
    const r = await createWebGPURenderer({ canvas, antialias: true, alpha: true }, { antialias: false, alpha: false });
    expect(built).toHaveLength(1);
    expect(r).toBe(built[0]);
    expect(r.ready, 'R3F needs an initialised renderer: it configures and renders it as soon as the promise settles').toBe(true);
    expect(r.params).toEqual({ canvas, antialias: false, alpha: false });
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
