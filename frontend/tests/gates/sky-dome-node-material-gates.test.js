import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createSkyDomeNodeMaterial } from '../../src/render/skyDomeNodeMaterial.js';
import { makeSkyDomeMaterial } from '../../src/render/skyDome.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE SKY UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). three's
 * WebGPURenderer draws no ShaderMaterial, so render/skyDome.js's dome did not draw under the flag. render/
 * skyDomeNodeMaterial.js is the same GLSL as nodes. No GPU here: the material is built by three's GLSL (WebGL 2 backend)
 * and WGSL (WebGPU) node builders on the dome's sphere, and the programs are read.
 */

let material;
const built = {};
beforeAll(async () => {
  material = createSkyDomeNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = new W.Mesh(new W.SphereGeometry(100, 16, 8), material);
    const scene = new W.Scene();
    scene.add(mesh);
    built[name] = await buildNodeMesh(Builder, mesh, scene);
  }
});

const boundNodes = (b) => b.builder.getBindings().flatMap((g) => g.bindings).flatMap((x) => (x.uniforms ?? []).map((u) => u.nodeUniform?.node)).filter(Boolean);

describe('the sky dome node material', () => {
  it('is drawn behind everything, inside out and unfogged, with the classic dome\'s uniforms under the same names', () => {
    expect([material.side, material.depthWrite, material.depthTest, material.fog]).toEqual([W.BackSide, false, false, false]);
    // Atmosphere.jsx writes `material.uniforms.<name>.value` each frame: every name the classic dome has, and no other.
    const classic = makeSkyDomeMaterial();
    expect(Object.keys(material.uniforms).sort()).toEqual(Object.keys(classic.uniforms).sort());
    for (const [k, v] of Object.entries(classic.uniforms)) {
      const mine = material.uniforms[k].value;
      if (v.value?.isColor || v.value?.isVector3) expect(mine.toArray(), k).toEqual(v.value.toArray());
      else expect(mine, k).toBe(v.value);
    }
    classic.dispose();
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the fragment program reads every uniform Atmosphere writes`, () => {
      const bound = boundNodes(built[name]);
      for (const [k, node] of Object.entries(material.uniforms)) expect(bound, `${k} is not bound`).toContain(node);
    });

    it(`${name.toUpperCase()}: the night layer runs when the star uniform rises, and holds the stars and the moon`, () => {
      const code = built[name].fragment;
      // The branch Atmosphere opens at dusk: a uniform against the skip threshold, not a constant that never opens.
      const at = code.search(/if \( \( (object\.)?nodeUniform\d+ > 0\.001 \) \)/);
      expect(at, 'no night branch on a uniform: the stars and the moon would never show').toBeGreaterThan(-1);
      const night = code.slice(at);
      expect(night, 'no star grid in the night branch').toMatch(/\b34(\.0)?\b/);
      expect(night, 'no moon disc in the night branch').toMatch(/0\.9982/);
    });
  }
});
