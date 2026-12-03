import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createMoteNodeMaterial } from '../../src/render/moteNodeMaterial.js';
import { makeMoteMaterial } from '../../src/render/moteMaterial.js';
import { nodeProgramFadesNear } from '../../src/render/motePresence.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE FIREFLIES UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). three's
 * WebGPURenderer draws no ShaderMaterial, so render/LightMotes.jsx's motes did not draw under the flag: no firefly at
 * night. render/moteNodeMaterial.js is the same GLSL (render/moteMaterial.js) as nodes. No GPU here: the material is
 * built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders on the motes' own instanced quad, with its
 * seed and phase attributes, and the programs are read.
 */

const COUNT = 140;
const moteMesh = (material) => {
  const mesh = new W.InstancedMesh(new W.PlaneGeometry(0.5, 0.5), material, COUNT);
  mesh.geometry.setAttribute('aSeed', new W.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3));
  mesh.geometry.setAttribute('aPhase', new W.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4));
  mesh.frustumCulled = false;
  return mesh;
};

let material;
const built = {};
beforeAll(async () => {
  material = createMoteNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = moteMesh(material);
    const scene = new W.Scene();
    scene.add(mesh);
    built[name] = await buildNodeMesh(Builder, mesh, scene);
  }
});

const boundNodes = (b) => b.builder.getBindings().flatMap((g) => g.bindings).flatMap((x) => (x.uniforms ?? []).map((u) => u.nodeUniform?.node)).filter(Boolean);
describe('the light motes node material', () => {
  it('is the classic motes\' additive, double-sided, depth-quiet glow, with the classic uniforms under the same names', () => {
    expect([material.transparent, material.depthWrite, material.blending, material.side]).toEqual([true, false, W.AdditiveBlending, W.DoubleSide]);
    // LightMotes' frame loop writes `material.uniforms.<name>.value`: every name the classic material has, and no other.
    const classic = makeMoteMaterial();
    expect(Object.keys(material.uniforms).sort()).toEqual(Object.keys(classic.uniforms).sort());
    for (const [k, v] of Object.entries(classic.uniforms)) {
      const mine = material.uniforms[k].value;
      if (v.value?.toArray) expect(mine.toArray(), k).toEqual(v.value.toArray());
      else expect(mine, k).toBe(v.value);
    }
    classic.dispose();
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the vertex program drifts each mote from its seed and phase, and binds no instance matrix`, () => {
      const attrs = built[name].builder.getAttributesArray();
      expect(attrs.map((a) => a.type).sort(), `attributes: ${attrs.map((a) => `${a.name}:${a.type}`)}`).toEqual(['vec2', 'vec3', 'vec3', 'vec4']);
      const bound = boundNodes(built[name]);
      for (const k of ['uTime', 'uOrigin', 'uBox', 'uScale', 'uOpacity', 'uColor']) {
        expect(bound, `${k} is not bound: LightMotes' write would never reach the GPU`).toContain(material.uniforms[k]);
      }
    });

    it(`${name.toUpperCase()}: a mote fades out as it nears the camera, over the shared near range`, () => {
      // MOTE_NEAR's two edges, in a smoothstep on the eye distance, so a mote never sits on the lens.
      // The same matcher the running game's readMotes applies to the program three built for the live mesh.
      expect(nodeProgramFadesNear(built[name].vertex), `no near-camera fade:\n${built[name].vertex}`).toBe(true);
    });
  }
});
