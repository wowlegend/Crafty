import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createMeadowNodeMaterial } from '../../src/render/meadowNodeMaterial.js';
import { meadowGeometry } from '../../src/render/Meadow.jsx';
import { meadowClumps } from '../../src/world/meadow.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE MEADOW UNDER THE WEBGPU RENDERER. three's WebGPURenderer drops render/meadowMaterial.js's onBeforeCompile patch,
 * so without its node twin the clumps would sit at the world origin, unturned, unswayed and lit as cards facing the
 * camera. No GPU here: the material is built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders on a
 * chunk's real meadow geometry, as a chunk mounts it, and the programs are read.
 */

const chunkMesh = (material) => {
  const m = meadowClumps({ grass: new Uint8Array(4).fill(1), size: 2, originX: 8, originZ: 3, groundAt: () => 41 });
  const geometry = meadowGeometry(m);
  geometry.instanceCount = m.count;
  const mesh = new W.Mesh(geometry, material);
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
  material = createMeadowNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = chunkMesh(material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
});

const bindings = (b) => b.builder.getBindings().flatMap((g) => g.bindings);
// A uniform group lists its uniforms, each wrapping its node; a uniform buffer (the bend sources' array) is the node.
const boundNodes = (b) => bindings(b).flatMap((x) => [x.isNodeUniformBuffer ? x.nodeUniform : null, ...(x.uniforms ?? []).map((u) => u.nodeUniform?.node)]).filter(Boolean);

describe('the meadow node material', () => {
  it('is the classic twin\'s lit, double-sided, opaque surface, its uniforms under the classic names', () => {
    expect(material.isMeshLambertNodeMaterial).toBe(true);
    expect(material.side).toBe(W.DoubleSide);
    expect(material.transparent).toBe(false);
    const u = material.userData.shader?.uniforms;
    expect(Object.keys(u ?? {}).sort()).toEqual(['entityPositions', 'meadowFade', 'time']);
    expect(u.entityPositions.value).toHaveLength(8);
    expect(u.entityPositions.value.every((v) => v.isVector3 && v.y > 9990)).toBe(true);
    expect(u.meadowFade.value.isVector3).toBe(true);
  });

  it('sends the wind clock, the fade and the bend sources once a render, not once a chunk', () => {
    // three uploads a uniform in its default group again for every draw that reads it.
    const sent = [];
    for (const b of bindings(built.wgsl)) {
      if (b.isNodeUniformBuffer) sent.push(['bend sources', b.groupNode.name]);
      for (const u of b.uniforms ?? []) {
        const node = u.nodeUniform?.node;
        if (node === material.userData.shader.uniforms.time) sent.push(['time', b.groupNode.name]);
        if (node?.value === material.userData.shader.uniforms.meadowFade.value) sent.push(['fade', b.groupNode.name]);
      }
    }
    expect(Object.fromEntries(sent)).toEqual({ time: 'render', fade: 'render', 'bend sources': 'render' });
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the vertex program reads each clump's foot, layer, tint and blade height, and binds the wind clock and the thinning`, () => {
      const types = built[name].builder.getAttributesArray().map((a) => a.type);
      // position, normal and the clump's foot and layer (vec4), its tint, and how far up its blade a vertex is.
      expect(types.filter((t) => t === 'vec4'), `no clump foot: ${types}`).toHaveLength(1);
      expect(types.filter((t) => t === 'vec3'), `no clump tint: ${types}`).toHaveLength(3);
      expect(types.filter((t) => t === 'float'), `no blade height: ${types}`).toHaveLength(1);
      const bound = boundNodes(built[name]);
      expect(bound, 'the wind clock is not bound: the clumps would stand still').toContain(material.userData.shader.uniforms.time);
      // The driver sets the Vector3 the thinning's uniform holds.
      expect(bound.some((n) => n.value === material.userData.shader.uniforms.meadowFade.value), 'the thinning is not bound: every layer would draw at every distance').toBe(true);
    });

    it(`${name.toUpperCase()}: the bend sources the driver writes reach the vertex program`, () => {
      const arrays = boundNodes(built[name]).filter((n) => Array.isArray(n.array));
      expect(arrays.map((n) => n.array), 'the bend sources are not bound: the player would not push the grass aside').toContain(material.userData.shader.uniforms.entityPositions.value);
      expect(built[name].vertex, 'no bend radius in the vertex program').toMatch(/2\.2\b/);
    });
  }

  it('shades the clump with a normal bent toward world up, not the blade\'s own', () => {
    expect(material.normalNode, 'the clump would light as cards facing the camera').toBeTruthy();
  });
});
