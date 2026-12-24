import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { generateMesh } from '../../src/world/mesher.js';
import { packMesh } from '../../src/world/chunkPayload.js';
import { CHUNK_VOLUME, voxelIndex } from '../../src/world/chunkLayout.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { createTerrainNodeMaterial } from '../../src/world/terrainNodeMaterial.js';
import { terrainTextures } from '../../src/world/terrainTextures.ts';
import { TERRAIN_SURFACE } from '../../src/world/terrainSurface.ts';
import { buildNodeMesh, boundTextures } from './_nodeBuild.js';

/** THE LAND'S MATERIAL (world/terrainNodeMaterial.ts), built by three's own two builders on a real chunk mesh from the real mesher. */

const chunkMesh = (material) => {
  const blocks = new Uint8Array(CHUNK_VOLUME);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    for (let y = 0; y < 40; y++) blocks[voxelIndex(x, y, z)] = BLOCK_ID.stone;
    blocks[voxelIndex(x, 40, z)] = BLOCK_ID.grass;
  }
  blocks[voxelIndex(4, 41, 4)] = BLOCK_ID.leaves;
  blocks[voxelIndex(8, 41, 8)] = BLOCK_ID.gold;
  const m = packMesh(generateMesh(0, 0, blocks, undefined)); // as the worker posts it
  const g = new W.BufferGeometry();
  g.setAttribute('position', new W.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new W.BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new W.BufferAttribute(m.uvs, 2));
  g.setAttribute('color', new W.BufferAttribute(m.colors, 3));
  g.setAttribute('aAO', new W.BufferAttribute(m.ao, 1));
  g.setIndex(new W.BufferAttribute(m.indices, 1));
  const mesh = new W.Mesh(g, material);
  mesh.castShadow = true;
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
let cloudShadeApplied = 0;
beforeAll(async () => {
  material = createTerrainNodeMaterial();
  // The cloud shade rides on the sun's shadow: count the times three hands the shadow to it while building.
  const received = material.receivedShadowNode;
  if (received) material.receivedShadowNode = (shadow) => { cloudShadeApplied++; return received(shadow); };
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = chunkMesh(material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
});

describe('the terrain node material', () => {
  it('is a lit standard node material with the land\'s surface and the uniforms the game writes', () => {
    expect(material.isMeshStandardNodeMaterial).toBe(true);
    expect([material.roughness, material.metalness]).toEqual([TERRAIN_SURFACE.roughness, TERRAIN_SURFACE.metalness]);
    // The block id and the biome ride in the colour attribute; the material must not multiply the albedo by them.
    expect(material.vertexColors).toBe(false);
    const u = material.userData.shader?.uniforms;
    expect(Object.keys(u ?? {}).sort()).toEqual(['mood', 'skyHorizon', 'uAoFloor', 'uCloudCover', 'uOreGlow', 'uSunDir', 'uTime'].sort());
    expect(u.skyHorizon.value.isColor && u.uAoFloor.value.isColor && u.uSunDir.value.isVector3).toBe(true);
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: reads the half-float tile coordinates as floats`, () => {
      expect(built[name].vertex).toMatch(name === 'wgsl' ? /@location\(\s*\d+\s*\) uv : vec2<f32>/ : /\bin vec2 uv;/);
    });

    it(`${name.toUpperCase()}: the fragment samples the shared block texture array and the ore glow array`, () => {
      const textures = boundTextures(built[name], 'fragment');
      const { voxelTextures, oreGlowTex } = terrainTextures();
      expect(textures, 'the block texture array is not bound to the fragment program').toContain(voxelTextures);
      expect(textures, 'the ore glow array is not bound to the fragment program').toContain(oreGlowTex);
    });

    it(`${name.toUpperCase()}: the vertex program reads the mesher's AO and colour attributes`, () => {
      const names = built[name].builder.getAttributesArray().map((a) => a.name);
      expect(names).toEqual(expect.arrayContaining(['aAO', 'color', 'uv', 'normal', 'position']));
    });
  }

  it('the cloud shade is applied to the shadow-casting sun in both builds', () => {
    expect(cloudShadeApplied, 'three never handed the sun\'s shadow to the material\'s receivedShadowNode').toBeGreaterThanOrEqual(2);
  });

  it('a write to userData.shader.uniforms reaches the uniform the program binds', () => {
    const { mood } = material.userData.shader.uniforms;
    const bound = built.glsl.builder.getBindings().flatMap((g) => g.bindings).flatMap((b) => b.uniforms ?? []).map((u) => u.nodeUniform?.node);
    expect(bound, 'the program does not bind the node userData.shader.uniforms.mood names').toContain(mood);
    mood.value = 1.5;
    expect(mood.value).toBe(1.5);
  });

  // tests/e2e/ore-glow.spec.js switches the glow off by zeroing uOreGlow's table in place.
  it('a write into userData.shader.uniforms.uOreGlow in place reaches the ore glow array the fragment binds, at its next update', () => {
    const table = material.userData.shader.uniforms.uOreGlow?.value;
    expect(table, 'the node material does not name its ore glow table uOreGlow').toBeInstanceOf(Float32Array);
    const gold = BLOCK_ID.gold;
    expect(table[gold], 'gold has no glow in the table').toBeGreaterThan(0);
    // The nodes three refreshes at each render: a uniform array is one, which is how the table reaches the GPU.
    const nodes = built.glsl.builder.updateNodes.filter((n) => n.isArrayBufferNode);
    const bound = nodes.find((n) => n.array === table);
    expect(bound, 'no uniform array the program refreshes reads the uOreGlow table').toBeTruthy();
    const shipped = Float32Array.from(table);
    table.fill(0);
    bound.update();
    expect(bound.value[gold * 4], 'zeroing the table in place did not reach the bound buffer').toBe(0);
    table.set(shipped);
    bound.update();
    expect(bound.value[gold * 4]).toBe(shipped[gold]);
  });
});

