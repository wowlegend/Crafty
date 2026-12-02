import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createGrassNodeMaterial } from '../../src/render/grassNodeMaterial.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE GRASS UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). three's
 * WebGPURenderer drops OptimizedGrassSystem.jsx's onBeforeCompile patch, so the blades would stand rigid, ignore the
 * player walking through them, and light like vertical cards facing the camera. render/grassNodeMaterial.js is the
 * same patch as nodes. No GPU here: the material is built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node
 * builders on a real instanced tuft, as a chunk mounts it (its instance matrices and per-blade tint), and the programs
 * are read.
 */

const tuftMesh = (material) => {
  const mesh = new W.InstancedMesh(new W.PlaneGeometry(0.4, 0.7), material, 3);
  const m = new W.Matrix4();
  for (let i = 0; i < 3; i++) {
    mesh.setMatrixAt(i, m.makeTranslation(i * 2, 41, 3));
    mesh.setColorAt(i, new W.Color(1, 0.95, 1.05));
  }
  mesh.receiveShadow = true;
  return mesh;
};

const sceneWith = (mesh) => {
  const scene = new W.Scene();
  const sun = new W.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  scene.add(sun, new W.HemisphereLight(0x88aaff, 0x443322, 1), mesh);
  return scene;
};

let material;
const built = {};
beforeAll(async () => {
  material = createGrassNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = tuftMesh(material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
});

const bindings = (b) => b.builder.getBindings().flatMap((g) => g.bindings);
// A uniform group lists its uniforms, each wrapping its node; a uniform buffer (the bend sources' array) is the node.
const boundNodes = (b) => bindings(b).flatMap((x) => [x.isNodeUniformBuffer ? x.nodeUniform : null, ...(x.uniforms ?? []).map((u) => u.nodeUniform?.node)]).filter(Boolean);

describe('the grass node material', () => {
  it('is the classic blade\'s lit, double-sided, opaque surface, its uniforms under the classic shader\'s names', () => {
    expect(material.isMeshLambertNodeMaterial).toBe(true);
    expect(material.side).toBe(W.DoubleSide);
    expect(material.transparent).toBe(false);
    const u = material.userData.shader?.uniforms;
    // GrassWindDriver writes `time.value` and sets each Vector3 of `entityPositions.value` every frame.
    expect(Object.keys(u ?? {}).sort()).toEqual(['entityPositions', 'time']);
    expect(u.entityPositions.value).toHaveLength(8);
    expect(u.entityPositions.value.every((v) => v.isVector3 && v.y > 9990)).toBe(true);
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the vertex program reads each blade's matrix once and its tint, and binds the wind clock`, () => {
      const types = built[name].builder.getAttributesArray().map((a) => a.type);
      // position and normal, the matrix's four columns (bound once: the material does the instancing), the tint.
      expect(types.filter((t) => t === 'vec4'), `the blade matrix is not bound exactly once: ${types}`).toHaveLength(4);
      expect(types.filter((t) => t === 'vec3'), `no per-blade tint: ${types}`).toHaveLength(3);
      expect(boundNodes(built[name]), 'the wind clock is not bound: the blades would stand still').toContain(material.userData.shader.uniforms.time);
    });

    it(`${name.toUpperCase()}: the bend sources the driver writes reach the vertex program`, () => {
      const arrays = boundNodes(built[name]).filter((n) => Array.isArray(n.array));
      expect(arrays.map((n) => n.array), 'the bend sources are not bound: the player would not push the blades aside').toContain(material.userData.shader.uniforms.entityPositions.value);
      expect(built[name].vertex, 'no bend radius in the vertex program').toMatch(/2\.2\b/);
    });
  }

  it('shades the blade with a normal bent toward world up, not the card\'s own', () => {
    expect(material.normalNode, 'the blade would light as a vertical card facing the camera').toBeTruthy();
  });
});
