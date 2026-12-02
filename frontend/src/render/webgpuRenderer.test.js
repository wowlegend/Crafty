import { describe, it, expect, vi } from 'vitest';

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

const nodeTerrain = { name: 'terrain (node)' };
vi.mock('../world/terrainNodeMaterial.js', () => ({ createTerrainNodeMaterial: () => nodeTerrain }));

const { createWebGPURenderer } = await import('./webgpuRenderer.js');
const { activeTerrainMaterial, setActiveTerrainMaterial, terrainMaterial } = await import('../world/terrainMaterial.js');

describe('the WebGPU renderer factory', () => {
  it("returns three's WebGPURenderer only once init() has finished, with R3F's defaults and the game's options", async () => {
    const canvas = { tag: 'canvas' };
    const r = await createWebGPURenderer({ canvas, antialias: true, alpha: true }, { antialias: false, alpha: false });
    expect(built).toHaveLength(1);
    expect(r).toBe(built[0]);
    expect(r.ready, 'R3F needs an initialised renderer: it configures and renders it as soon as the promise settles').toBe(true);
    expect(r.params).toEqual({ canvas, antialias: false, alpha: false });
  });

  it('installs the terrain node material before it returns', async () => {
    setActiveTerrainMaterial(terrainMaterial);
    expect(activeTerrainMaterial()).toBe(terrainMaterial);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(activeTerrainMaterial(), 'the chunks would draw with the classic material, whose shader patch this renderer drops').toBe(nodeTerrain);
  });
});
