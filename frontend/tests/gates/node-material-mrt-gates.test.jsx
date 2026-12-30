// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as W from 'three/webgpu';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// The chain's output pipeline needs a GPU; the world pass's targets, which this file reads, do not.
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal();
  class NoPipeline { constructor(renderer, outputNode) { this.outputNode = outputNode; } render() {} dispose() {} }
  return { ...actual, RenderPipeline: NoPipeline };
});
const { buildNodeMesh } = await import('./_nodeBuild.js');
const { buildNodePostChain, transparentTargets } = await import('../../src/render/nodePostFx.jsx');
const { createCoverMap } = await import('../../src/render/coverMap.js');
const { TREE_KINDS } = await import('../../src/world/treeKinds.js');
const { LOADED_MASK_SIZE } = await import('../../src/world/loadedChunks.js');

// Every material draws into every target of the world pass: WebGPU rejects a pipeline whose shader writes fewer outputs than the pass has targets, and the
// thing is not drawn, with one warning in the console.

// Every module that exports a node material factory; a new one is built here without being listed.
const MODULES = import.meta.glob(['../../src/**/*Material.ts', '../../src/render/Outlines.tsx']);
const cut = () => ({ tex: new W.DataTexture(new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE), LOADED_MASK_SIZE, LOADED_MASK_SIZE, W.RedFormat), origin: new W.Vector2() });
const ARGS = {
  createGrassNodeMaterial: () => [createCoverMap().textures],
  createCoverPropNodeMaterial: () => [createCoverMap().textures, { detail: new W.DataArrayTexture(new Uint8Array(4), 1, 1, 1), relief: new W.DataArrayTexture(new Uint8Array(4), 1, 1, 1) }],
  createFarLandNodeMaterial: () => [{ cut: cut() }],
  createFarTreeNodeMaterial: () => [{
    atlas: { colour: { picture: W.TSL.texture(new W.Texture()) }, shape: { picture: W.TSL.texture(new W.Texture()) }, bounds: TREE_KINDS.flatMap(() => [new W.Vector2(3, 4), new W.Vector2(3, 4)]) },
    reach: W.TSL.uniform(new W.Vector2(1, 2)), cut: cut(), beyond: W.TSL.uniform(0),
  }],
};

/** The number of `@location` outputs of the WGSL fragment entry point's return struct. */
function entryOutputs(wgsl) {
  const ret = /fn main\((?:[^()]|\([^()]*\))*\)\s*->\s*(\w+)/s.exec(wgsl)?.[1];
  const body = new RegExp(`struct ${ret}\\s*\\{([^}]*)\\}`).exec(wgsl)?.[1] ?? '';
  return (body.match(/@location\(/g) ?? []).length;
}

const factories = [];
let world, plain; // the pass with the ambient light, and without it

beforeAll(async () => {
  for (const load of Object.values(MODULES)) {
    const mod = await load();
    for (const [name, fn] of Object.entries(mod)) if (/^(create\w*NodeMaterial|make\w*Material)$/.test(name)) factories.push([name, fn]);
  }
  const vm = { hands: new W.Group(), scene: new W.Scene(), camera: new W.PerspectiveCamera() };
  [world, plain] = [true, false].map((ambient) => buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), vm, null, { temporal: true, ambient }).world);
  for (const w of [world, plain]) w.setSize(4, 4);
});

describe('node materials under the WebGPU world pass', () => {
  it('finds every node material factory the game has', () => {
    expect(factories.map(([n]) => n).sort()).toEqual(expect.arrayContaining([
      'createSkyDomeNodeMaterial', 'createOutlineNodeMaterial', 'makeMoteMaterial',
      'makeRibbonMaterial', 'createTerrainNodeMaterial', 'createGrassNodeMaterial', 'createCoverPropNodeMaterial',
    ]));
  });

  it('grass, flowers and stones stand in the day for somebody who looks out of a cave: the dark is their own place\'s, and not the meadow\'s', () => {
    for (const [name, create] of factories) if (/Grass|CoverProp/.test(name)) expect(create(...ARGS[name]()).userData.openSky, name).toBe(true);
  });

  it.each([['the ambient light on', () => world, 4], ['a tier without it', () => plain, 2]])('each writes one output per target of the pass it is drawn in: %s', async (_, passOf, want) => {
    const pass = passOf(), built = [];
    expect(pass.renderTarget.textures).toHaveLength(want);
    for (const [name, create] of factories) {
      const material = create(...(ARGS[name]?.() ?? []));
      const targets = material.transparent ? transparentTargets() : pass.getMRT();
      // Instanced, since the motes read the instance matrix; the others ignore it.
      const mesh = new W.InstancedMesh(new W.PlaneGeometry(1, 1), material, 2);
      const { fragment, logged } = await buildNodeMesh(mesh, new W.Scene(), undefined, {
        features: ['rg11b10ufloat-renderable'], target: pass.renderTarget, mrt: targets,
      });
      built.push({ name, outputs: entryOutputs(fragment), want, errors: logged.filter(([k]) => k === 'error') });
    }
    expect(built.length).toBe(factories.length);
    for (const b of built) expect(b, b.name).toEqual({ name: b.name, outputs: b.want, want: b.want, errors: [] });
  });
});
