import { describe, it, expect } from 'vitest';
import * as W from 'three/webgpu';
import { createWaterMaterial } from '../../src/render/waterMaterial.js';
import { createDepthsMaterial, createUndersideMaterial } from '../../src/render/underwaterMaterial.js';
import { createWakes } from '../../src/render/waterWakes.js';
import { createSplash } from '../../src/render/waterSplash.js';
import { SWELL_MAX } from '../../src/render/waterNodes.js';
import { transparentTargets } from '../../src/render/nodePostFx.jsx';
import { buildWaterMap, shoreDistance, toHalf, waterMapOrigin, WATER_NEAR_STEP } from '../../src/world/waterMap.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { SEA_LEVEL } from '../../src/world/oceanProfile.js';
import { FAR_WATER_SINK } from '../../src/world/farField.ts';
import { buildNodeMesh } from './_nodeBuild.js';

/** THE WATER'S SHADERS BUILD, on both of three's backends and for the temporal chain's targets, four with the ambient light and
 *  two without it: a material three cannot build is drawn as nothing, with one console line. No GPU, so how it looks is for the eyes. */
const TARGETS = [['output', 'diffuseColor', 'normal', 'velocity'], ['output', 'velocity']];
const target = (names) => {
  const t = new W.RenderTarget(8, 8, { count: names.length });
  names.forEach((name, i) => { t.textures[i].name = name; });
  return t;
};

describe('the water\'s materials build', () => {
  const wakes = createWakes();
  const make = {
    'surface, high': () => createWaterMaterial({ wakes, tier: 'high' }),
    'surface, med': () => createWaterMaterial({ wakes, tier: 'med' }),
    'surface, low': () => createWaterMaterial({ wakes, tier: 'low' }),
    'from beneath': createUndersideMaterial,
    'the depths': createDepthsMaterial,
    splashes: () => createSplash().mesh.material,
  };
  for (const [name, build] of Object.entries(make)) {
    it.each([['GLSL', W.GLSLNodeBuilder, null], ['WGSL, four targets', W.WGSLNodeBuilder, TARGETS[0]], ['WGSL, two', W.WGSLNodeBuilder, TARGETS[1]]])(`${name}: %s`, async (_, Builder, names) => {
      const mesh = new W.Mesh(new W.PlaneGeometry(2, 2), build());
      const scene = new W.Scene();
      scene.add(mesh);
      const made = await buildNodeMesh(Builder, mesh, scene, undefined, names ? { target: target(names), mrt: transparentTargets() } : {});
      expect(made.logged, made.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(made.fragment.length).toBeGreaterThan(200);
      if (names) expect(made.fragment, 'the temporal chain\'s other targets are not written').toContain(`@location( ${names.length - 1} )`);
    });
  }
});

describe('the map of the ground under the water', () => {
  const { noise2D } = makeWorldNoise(12345);
  const size = 32;
  const half = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024); };

  it('holds the depth of the generator\'s own ground, and the shore on the side it lies', () => {
    const o = waterMapOrigin(-118, 20, WATER_NEAR_STEP, size);
    const map = buildWaterMap(noise2D, o.x, o.z, WATER_NEAR_STEP, size);
    let wet = 0, dry = 0;
    for (let j = 0; j < size; j += 5) {
      for (let i = 0; i < size; i += 5) {
        const k = (j * size + i) * 4;
        const depth = SEA_LEVEL - columnSurface(noise2D, o.x + i * WATER_NEAR_STEP, o.z + j * WATER_NEAR_STEP).groundY - 0.5;
        expect(half(map.shape[k])).toBeCloseTo(depth, 1);
        expect(Math.sign(half(map.shape[k + 1]))).toBe(depth > 0 ? 1 : -1);
        if (depth > 0) wet++; else dry++;
      }
    }
    expect(Math.min(wet, dry), 'the map does not straddle the shore').toBeGreaterThan(3);
  });

  it('measures the metres to a straight shore', () => {
    const depth = Float32Array.from({ length: size * size }, (_, k) => ((k % size) - 12.4) * 0.5);
    const d = shoreDistance(depth, size, 2);
    for (const i of [2, 10, 13, 20, 30]) expect(d[16 * size + i]).toBeCloseTo((i - 12.4) * 2, 0);
  });

  it('a river carries its current along its own line', () => {
    const o = waterMapOrigin(38, 1370, WATER_NEAR_STEP, size);
    const map = buildWaterMap(noise2D, o.x, o.z, WATER_NEAR_STEP, size);
    const k = (16 * size + 16) * 4;
    const x = half(map.shape[k + 2]), z = half(map.shape[k + 3]);
    expect(Math.hypot(x, z)).toBeGreaterThan(0.3);
    const ahead = columnSurface(noise2D, 38 + x * 8, 1370 + z * 8).river, across = columnSurface(noise2D, 38 - z * 8, 1370 + x * 8).river;
    expect(ahead.dist, 'the current runs into the bank').toBeLessThan(across.dist);
  });

  it('half floats round-trip without Float16Array', () => {
    for (const v of [0, 1, -2.5, 19.75, -60, 0.125, 162.4]) expect(half(toHalf(v))).toBeCloseTo(v, 0);
  });

  it('the swell never dips under the horizon\'s flat water', () => expect(SWELL_MAX).toBeLessThan(FAR_WATER_SINK));
});
