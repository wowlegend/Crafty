import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createRibbonNodeMaterial } from '../../src/render/ribbonNodeMaterial.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE SWORD RIBBON UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2).
 * three's WebGPURenderer draws no ShaderMaterial, so render/playerRender.jsx's swing trail (render/ribbonMaterial.js) did not draw under the flag.
 * render/ribbonNodeMaterial.js is the same GLSL as nodes. No GPU here: the material is built by three's GLSL (WebGL 2
 * backend) and WGSL (WebGPU) node builders on a strip like the trail's, and the programs are read.
 */

let material;
const built = {};
beforeAll(async () => {
  material = createRibbonNodeMaterial(new W.Color('#00ffff'));
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = new W.Mesh(new W.PlaneGeometry(1, 0.2, 8, 1), material);
    const scene = new W.Scene();
    scene.add(mesh);
    built[name] = await buildNodeMesh(Builder, mesh, scene);
  }
});

const boundNodes = (b) => b.builder.getBindings().flatMap((g) => g.bindings).flatMap((x) => (x.uniforms ?? []).map((u) => u.nodeUniform?.node)).filter(Boolean);

describe('the sword ribbon node material', () => {
  it('is the classic ribbon\'s additive, double-sided, depth-quiet glow, in the weapon\'s colour under the classic name', () => {
    expect([material.transparent, material.depthWrite, material.blending, material.side]).toEqual([true, false, W.AdditiveBlending, W.DoubleSide]);
    expect(Object.keys(material.uniforms)).toEqual(['uColor']);
    expect(material.uniforms.uColor.value.getHexString()).toBe('00ffff');
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
    });

    it(`${name.toUpperCase()}: the fragment program reads the weapon colour, fades along the trail and feathers across it`, () => {
      expect(boundNodes(built[name]), 'the weapon colour is not bound').toContain(material.uniforms.uColor);
      expect(built[name].fragment, 'no fade along the trail').toMatch(/0\.45\b/);
      expect(built[name].fragment, 'no feathering across the trail').toMatch(/\bsin\s*\(/);
    });
  }
});
