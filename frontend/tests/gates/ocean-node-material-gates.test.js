import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { createOceanNodeMaterial, gerstnerNode } from '../../src/render/oceanNodeMaterial.js';
import { oceanLookUniforms, writeOceanLight, OCEAN_SURFACE } from '../../src/render/oceanLook.js';
import { gerstnerDisplace, gerstnerNormal, SEA_LEVEL, WAVES } from '../../src/world/oceanProfile.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE SEA UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). three's
 * WebGPURenderer drops render/Ocean.jsx's onBeforeCompile patch, so the sea would draw as a flat, foamless plane with no
 * sky in it. render/oceanNodeMaterial.js is the same patch as nodes. Two checks: the wave terms, run on plain numbers,
 * are the tested JS surface (gerstnerDisplace, gerstnerNormal); and the material is built by three's own GLSL (WebGL 2
 * backend) and WGSL (WebGPU) node builders on the real plane, with no GPU, and the programs are read.
 */

// Plain numbers with the node API's arithmetic shape, so the node terms can be run and compared.
const num = (v) => ({
  v,
  add: (o) => num(v + (o.v ?? o)),
  sub: (o) => num(v - (o.v ?? o)),
  mul: (o) => num(v * (o.v ?? o)),
  toVar: () => num(v),
});
const OPS = {
  float: num,
  cos: (a) => num(Math.cos(a.v)),
  sin: (a) => num(Math.sin(a.v)),
  inversesqrt: (a) => num(1 / Math.sqrt(a.v)),
  vec3: (x, y, z) => ({ v: [x.v, y.v, z.v], toVar() { return this; } }),
};
const runWaves = (x, z, t, opts = {}) => gerstnerNode({ x: num(x), y: num(z) }, num(t), { ops: OPS, ...opts });

describe('the ocean node material\'s waves', () => {
  it('reproduce gerstnerDisplace and gerstnerNormal at sample points and times', () => {
    let checked = 0;
    for (const [x, z, t] of [[0, 0, 0], [12.5, -7.25, 3.1], [-40, 91, 17.7], [203.3, 5.5, 4.0]]) {
      const { disp, nrm } = runWaves(x, z, t);
      const d = gerstnerDisplace(x, z, t);
      const n = gerstnerNormal(x, z, t);
      expect(disp.v[0]).toBeCloseTo(d.x - x, 5);
      expect(disp.v[1]).toBeCloseTo(d.y - SEA_LEVEL, 5);
      expect(disp.v[2]).toBeCloseTo(d.z - z, 5);
      for (let k = 0; k < 3; k++) expect(nrm.v[k]).toBeCloseTo(n[k], 5);
      checked++;
    }
    expect(checked).toBe(4);
  });

  it('carry the steepness into the normal: one wave at Q = 0.8, where the shipped Q = 1 would hide a dropped Q', () => {
    const { disp, nrm } = runWaves(0.25, 0, 0, { waves: [[1, 0, Math.PI * 2, 0.5, 3]], q: 0.8 });
    expect(disp.v[1]).toBeCloseTo(0.5 * Math.sin(0.25), 6);
    expect(disp.v[0]).toBeCloseTo(0.8 * 0.5 * Math.cos(0.25), 6);
    const nx = -0.5 * Math.cos(0.25), ny = 1 - 0.8 * 0.5 * Math.sin(0.25), len = Math.hypot(nx, ny);
    expect(nrm.v[0]).toBeCloseTo(nx / len, 6);
    expect(nrm.v[1]).toBeCloseTo(ny / len, 6);
    expect(WAVES.length).toBeGreaterThan(1);
  });
});

const planeMesh = (material) => {
  const mesh = new W.Mesh(new W.PlaneGeometry(220, 220, 8, 8), material);
  mesh.geometry.setAttribute('aCell', new W.BufferAttribute(new Float32Array(81).fill(1), 1));
  mesh.rotation.x = -Math.PI / 2;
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
  material = createOceanNodeMaterial({ time: 4 });
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = planeMesh(material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
});

const boundUniformNodes = (b) => b.builder.getBindings().flatMap((g) => g.bindings).flatMap((x) => x.uniforms ?? []).map((x) => x.nodeUniform?.node);

describe('the ocean node material', () => {
  it('is the classic sea\'s lit, translucent surface, its uniforms under the classic patch\'s names', () => {
    expect(material.isMeshStandardNodeMaterial).toBe(true);
    expect([material.roughness, material.metalness, material.transparent, material.opacity]).toEqual([OCEAN_SURFACE.roughness, OCEAN_SURFACE.metalness, true, 1]);
    expect(material.opacityNode, 'how much shows through is the depth\'s to say').toBeTruthy();
    const u = material.userData.shader?.uniforms;
    expect(Object.keys(u ?? {}).sort()).toEqual(['uCalm', 'uCenter', 'uTime', ...Object.keys(oceanLookUniforms())].sort());
    expect(u.uTime.value).toBe(4);
    // Ocean.jsx's frame loop writes the hour's light through writeOceanLight, which must reach these nodes' values.
    writeOceanLight(u, { skyHorizon: new W.Color(0.1, 0.2, 0.3), keyDir: [0, 0, 1], keyColor: new W.Color(1, 1, 1), keyIntensity: 2, sunDir: [0, -1, 0] });
    expect(u.skyHorizon.value.toArray()).toEqual([0.1, 0.2, 0.3]);
    expect(u.uKeyDir.value.toArray()).toEqual([0, 0, 1]);
    expect(u.uNight.value, 'the night term does not reach the node').toBe(1);
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the vertex program moves the plane by the wave clock and the plane's centre`, () => {
      const bound = boundUniformNodes(built[name]);
      const { uTime, uCenter } = material.userData.shader.uniforms;
      expect(bound, 'the wave clock is not bound: the sea would not move').toContain(uTime);
      expect(bound, 'the plane\'s centre is not bound: the waves would ride with the camera').toContain(uCenter);
      expect(built[name].vertex, 'no wave term in the vertex program').toMatch(/\bcos\b/);
    });

    it(`${name.toUpperCase()}: the fragment program reads the foam, the sky colour, the key light and the night term`, () => {
      const bound = boundUniformNodes(built[name]);
      for (const k of ['uFoamColor', 'skyHorizon', 'uKeyDir', 'uKeyLight', 'uNight']) {
        expect(bound, `${k} is not bound`).toContain(material.userData.shader.uniforms[k]);
      }
      expect(built[name].fragment, 'the foam varying does not reach the fragment program').toMatch(/vFoam/);
    });
  }
});
