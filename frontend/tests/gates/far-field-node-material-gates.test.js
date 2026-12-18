import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createFarFieldNodeMaterial } from '../../src/world/farFieldNodeMaterial.js';
import { farFieldGeometry, farInnerRadius, layerMeanLinear, FAR_OUTER } from '../../src/world/farField.js';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';
import { LOADED_MASK_SIZE } from '../../src/world/loadedChunks.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { buildNodeMesh, boundTextures } from './_nodeBuild.js';

/**
 * THE FAR HORIZON UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2).
 * three's WebGPURenderer drops world/FarField.jsx's onBeforeCompile patch, so the ring would draw ungraded, unhazed and
 * over the loaded chunks it must give way to. world/farFieldNodeMaterial.js is the same patch as nodes. No GPU here: the
 * material is built by three's own GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders on a real ring from
 * world/farField.js, and the programs are read.
 */

const plain = (x) => ({ surfaceBlock: BLOCK_ID.grass, surfaceY: 40 + Math.floor(x / 10), isWater: false, biome: 'desert' });

const ringMesh = (material) => {
  const ring = farFieldGeometry({
    cx: 0, cz: 0, r0: farInnerRadius(4), r1: FAR_OUTER, rings: 6, sectors: 24, sample: plain,
    means: layerMeanLinear(createProceduralVoxelTextures()),
  });
  const g = new W.BufferGeometry();
  g.setAttribute('position', new W.BufferAttribute(ring.positions, 3));
  g.setAttribute('color', new W.BufferAttribute(ring.colors, 3));
  g.setIndex(new W.BufferAttribute(ring.index, 1));
  const mesh = new W.Mesh(g, material);
  // FarField.jsx: a material with a received-shadow node is drawn on a mesh that receives shadows.
  mesh.receiveShadow = !!material.receivedShadowNode;
  return mesh;
};

const sceneWith = (mesh) => {
  const scene = new W.Scene();
  const sun = new W.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  scene.add(sun, new W.HemisphereLight(0x88aaff, 0x443322, 1), mesh);
  return scene;
};

let material, maskTex, maskOrigin;
const built = {};
let cloudShadeApplied = 0;
beforeAll(async () => {
  maskTex = new W.DataTexture(new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE), LOADED_MASK_SIZE, LOADED_MASK_SIZE, W.RedFormat, W.UnsignedByteType);
  maskOrigin = new W.Vector2();
  material = createFarFieldNodeMaterial(maskTex, maskOrigin);
  const received = material.receivedShadowNode;
  if (received) material.receivedShadowNode = (shadow) => { cloudShadeApplied++; return received(shadow); };
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = ringMesh(material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
});

describe('the far field node material', () => {
  it('is a smooth-shaded lit node material whose per-frame uniforms carry the classic names', () => {
    expect(material.isMeshStandardNodeMaterial).toBe(true);
    expect(material.flatShading, 'far hills would shade in facets, not by the ring\'s smooth normals').toBe(false);
    const u = material.userData.shader?.uniforms;
    // The five FarField.jsx's useFrame writes each frame, and the mask origin it moves in place.
    expect(Object.keys(u ?? {}).sort()).toEqual(['mood', 'skyHorizon', 'uCloudCover', 'uMaskOrigin', 'uSunDir', 'uTime'].sort());
    expect(u.uMaskOrigin.value, 'the mask origin must be the Vector2 FarField moves, not a copy of it').toBe(maskOrigin);
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the fragment reads the loaded-chunk mask and discards over it`, () => {
      expect(boundTextures(built[name], 'fragment'), 'the loaded-chunk mask is not bound to the fragment program').toContain(maskTex);
      expect(built[name].fragment, 'no discard: the ring would draw over the loaded chunks').toMatch(/\bdiscard\b/);
    });

    it(`${name.toUpperCase()}: the vertex program reads the ring's colours`, () => {
      const names = built[name].builder.getAttributesArray().map((a) => a.name);
      expect(names).toEqual(expect.arrayContaining(['color', 'position']));
    });
  }

  it('the cloud shade is applied to the shadow-casting sun in both builds', () => {
    expect(cloudShadeApplied, 'three never handed the sun\'s shadow to the material\'s receivedShadowNode').toBeGreaterThanOrEqual(2);
  });

  it('a write to userData.shader.uniforms reaches the uniform the program binds', () => {
    const { mood } = material.userData.shader.uniforms;
    const bound = built.glsl.builder.getBindings().flatMap((g) => g.bindings).flatMap((b) => b.uniforms ?? []).map((x) => x.nodeUniform?.node);
    expect(bound, 'the program does not bind the node userData.shader.uniforms.mood names').toContain(mood);
  });
});
