// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import * as W from 'three/webgpu';
import { buildNodeMesh } from '../gates/_nodeBuild.js';
import { createFarLandNodeMaterial } from '../../src/world/farLandNodeMaterial.js';
import { createFarTreeNodeMaterial } from '../../src/world/farTreeNodeMaterial.js';
import { patchGrid, PATCH_STRIDE } from '../../src/world/farPatches.js';
import { TREE_KINDS } from '../../src/world/treeKinds.js';
import { LOADED_MASK_SIZE } from '../../src/world/loadedChunks.ts';
import { createHeightFogNode } from '../../src/render/heightFogNode.js';

// The far land's shaders build for WebGPU, and read few enough textures for the plainest adapter: a stage may bind 16,
// and the sun's three shadow cascades take three of them.
const MAX_TEXTURES = 13;
const cut = () => ({
  tex: new W.DataTexture(new Uint8Array(LOADED_MASK_SIZE ** 2), LOADED_MASK_SIZE, LOADED_MASK_SIZE, W.RedFormat), origin: new W.Vector2(),
});
const scene = () => {
  const s = new W.Scene();
  const sun = new W.DirectionalLight();
  sun.castShadow = true;
  s.add(sun, new W.HemisphereLight());
  return s;
};
async function build(geometry, names, material) {
  for (const name of names) geometry.setAttribute(name, new W.InstancedBufferAttribute(new Float32Array(PATCH_STRIDE * 2), PATCH_STRIDE));
  const mesh = new W.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return buildNodeMesh(W.WGSLNodeBuilder, mesh, scene(), undefined, { fogNode: createHeightFogNode() });
}
const textures = (wgsl) => (wgsl.match(/var\s+\w+\s*:\s*texture_/g) ?? []).length;

describe('the far land\'s shaders', () => {
  it.each([[1, false], [2, true]])('land, a vertex every %i cells, cut round the chunks: %s', async (step, cutting) => {
    const grid = patchGrid(step);
    const g = new W.InstancedBufferGeometry();
    g.setAttribute('position', new W.BufferAttribute(grid.position, 3));
    g.setAttribute('normal', new W.BufferAttribute(grid.position, 3));
    g.setIndex(new W.BufferAttribute(grid.index, 1));
    const { fragment, logged } = await build(g, ['farPatch'], createFarLandNodeMaterial({ step, cut: cutting ? cut() : null }));
    expect(logged).toEqual([]);
    expect(textures(fragment)).toBeLessThanOrEqual(MAX_TEXTURES);
  });

  it('trees', async () => {
    const atlas = { colour: new W.RenderTarget(4, 4), shape: new W.RenderTarget(4, 4), bounds: TREE_KINDS.flatMap(() => [new W.Vector2(3, 4), new W.Vector2(3, 4)]) };
    const { fragment, logged } = await build(new W.PlaneGeometry(2, 2), ['farTree', 'farTreeLook'], createFarTreeNodeMaterial({ atlas, reach: W.TSL.uniform(new W.Vector2(1, 2)), cut: cut() }));
    expect(logged).toEqual([]);
    expect(textures(fragment)).toBeLessThanOrEqual(MAX_TEXTURES);
  });
});
