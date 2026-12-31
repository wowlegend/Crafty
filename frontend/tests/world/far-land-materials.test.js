// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import * as W from 'three/webgpu';
import { buildNodeMesh } from '../gates/_nodeBuild.js';
import { createFarLandNodeMaterial } from '../../src/world/farLandNodeMaterial.js';
import { createFarTreeNodeMaterial } from '../../src/world/farTreeNodeMaterial.js';
import { wine } from '../../src/world/farGround.js';
import { skyFrameRef } from '../../src/render/mood.js';
import { patchGrid, PATCH_STRIDE } from '../../src/world/farPatches.js';
import { TREE_KINDS } from '../../src/world/treeKinds.js';
import { LOADED_MASK_SIZE } from '../../src/world/loadedChunks.js';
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
  return buildNodeMesh(mesh, scene(), undefined, { fogNode: createHeightFogNode() });
}
const textures = (wgsl) => (wgsl.match(/var\s+\w+\s*:\s*texture_/g) ?? []).length;

describe('the far land\'s shaders', () => {
  it.each([[1, false], [2, true]])('land, a vertex every %i cells, cut round the chunks: %s', async (step, cutting) => {
    const grid = patchGrid(cutting ? 1 : step);
    const g = new W.InstancedBufferGeometry();
    g.setAttribute('position', new W.BufferAttribute(grid.position, 3));
    g.setAttribute('normal', new W.BufferAttribute(grid.position, 3));
    g.setIndex(new W.BufferAttribute(grid.index, 1));
    const { fragment, logged } = await build(g, ['farPatch'], createFarLandNodeMaterial({ step, cut: cutting ? cut() : null }));
    expect(logged).toEqual([]);
    expect(textures(fragment)).toBeLessThanOrEqual(MAX_TEXTURES);
  });

  const trees = () => createFarTreeNodeMaterial({
    atlas: { colour: { picture: W.TSL.texture(new W.Texture()) }, shape: { picture: W.TSL.texture(new W.Texture()) }, bounds: TREE_KINDS.flatMap(() => [new W.Vector2(3, 4), new W.Vector2(3, 4)]) },
    reach: W.TSL.uniform(new W.Vector2(1, 2)), cut: cut(), beyond: W.TSL.uniform(0),
  });
  it('trees', async () => {
    const { fragment, logged } = await build(new W.PlaneGeometry(2, 2), ['farTree', 'farTreeLook'], trees());
    expect(logged).toEqual([]);
    expect(textures(fragment)).toBeLessThanOrEqual(MAX_TEXTURES);
  });

  it('a red moon takes the green out of the far woods, trees and roof, as it does of the near ones', () => {
    for (const material of [trees(), createFarLandNodeMaterial()]) {
      let read = false;
      material.colorNode.traverse((node) => { read ||= node === wine; });
      expect(read, material.name).toBe(true);
    }
    skyFrameRef.current.leaf.setRGB(0.46, 0.2, 0.4);
    wine.update({});
    expect(wine.value.toArray()).toEqual([0.46, 0.2, 0.4]);
    skyFrameRef.current.leaf.setRGB(1, 1, 1);
  });
});
