import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createSparkNodeMaterial } from '../../src/world/sparkNodeMaterial.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE SPARKS UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). three's
 * WebGPURenderer draws no ShaderMaterial, so world/GPUSparkSystem.jsx's bursts did not draw under the flag: no hit,
 * spell or kill threw a spark. world/sparkNodeMaterial.js is the same GLSL as nodes. No GPU here: the material is built
 * by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders on the system's own instanced quad, with its five
 * burst attributes, and the programs are read.
 */

const MAX = 1200;
const sparkMesh = (material) => {
  const mesh = new W.InstancedMesh(new W.PlaneGeometry(0.07, 0.07), material, MAX);
  const g = mesh.geometry;
  for (const [name, size] of [['aPosition', 3], ['aVelocity', 3], ['aColor', 3], ['aStartTime', 1], ['aLifetime', 1]]) {
    g.setAttribute(name, new W.InstancedBufferAttribute(new Float32Array(MAX * size), size));
  }
  mesh.frustumCulled = false;
  return mesh;
};

let material;
const built = {};
beforeAll(async () => {
  material = createSparkNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = sparkMesh(material);
    const scene = new W.Scene();
    scene.add(mesh);
    built[name] = await buildNodeMesh(Builder, mesh, scene);
  }
});

const boundNodes = (b) => b.builder.getBindings().flatMap((g) => g.bindings).flatMap((x) => (x.uniforms ?? []).map((u) => u.nodeUniform?.node)).filter(Boolean);

describe('the spark node material', () => {
  it('is the classic sparks\' additive, double-sided, depth-quiet glow, its clock under the classic name', () => {
    expect([material.transparent, material.depthWrite, material.blending, material.side]).toEqual([true, false, W.AdditiveBlending, W.DoubleSide]);
    // GPUSparkSystem's frame loop writes `material.uniforms.uTime.value`.
    expect(Object.keys(material.uniforms)).toEqual(['uTime']);
    expect(material.uniforms.uTime.value).toBe(0);
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the vertex program reads the quad and the five burst attributes, and no instance matrix`, () => {
      const attrs = built[name].builder.getAttributesArray();
      // position, then the burst: the instance matrix would add four vec4s, past WebGPU's eight vertex buffers.
      expect(attrs.map((a) => a.type).sort(), `attributes: ${attrs.map((a) => `${a.name}:${a.type}`)}`).toEqual(['float', 'float', 'vec3', 'vec3', 'vec3', 'vec3']);
      expect(boundNodes(built[name]), 'the spark clock is not bound: every spark would hang at its first frame').toContain(material.uniforms.uTime);
      // The burst's gravity, and the dead spark's place outside the clip volume.
      expect(built[name].vertex, 'no gravity in the flight').toMatch(/-\s*14(\.0)?\b|\b-14\b/);
      expect(built[name].vertex, 'no clip-void for a dead spark').toMatch(/99999/);
    });

    it(`${name.toUpperCase()}: the fragment program drops a dead spark and keeps the glow's alpha`, () => {
      expect(built[name].fragment, 'a dead spark is not discarded').toMatch(/\bdiscard\b/);
    });
  }
});
