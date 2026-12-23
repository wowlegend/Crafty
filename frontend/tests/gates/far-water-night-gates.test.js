import { describe, it, expect, beforeAll } from 'vitest';
import { ShaderLib } from 'three';
import * as W from 'three/webgpu';
import { float } from 'three/tsl';
import { farWaterNight, farWaterNightGlsl, FAR_WATER_Y, FAR_WATER_BAND } from '../../src/world/farWater.js';
import { farWaterNightNode, createFarFieldNodeMaterial } from '../../src/world/farFieldNodeMaterial.js';
import { farFieldMaterialFactory } from '../../src/world/FarField.jsx';
import { farFieldVertices, farInnerRadius, layerMeanLinear, snapCentre, FAR_OUTER, FAR_SKIRT, FAR_SECTORS, FAR_WATER_LINEAR } from '../../src/world/farField.js';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';
import { seedClimate, surfaceBlockAt } from '../../src/world/climate.js';
import { LOADED_MASK_SIZE } from '../../src/world/loadedChunks.js';
import { NIGHT_DESAT, nightOf } from '../../src/render/oceanLook.js';
import { sampleMood } from '../../src/render/mood.js';
import { evalNode } from './_nodeEval.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE FAR SEA FADES AT NIGHT AS THE NEAR SEA DOES.
 * The near sea's albedo gives up NIGHT_DESAT of its chroma by night (render/oceanLook.js); the far field drew its water
 * as the ocean's cyan at every hour, so on the real-GPU coast frames at midnight the far sea read bright tropical teal
 * beside a grey-blue near sea. world/farWater.js gives the far field's water the same night term, weighted by how close
 * a fragment lies to the far water's height. Here: the term is the near sea's at every hour, it lands on the far
 * field's water and on none of its land (a real ring at the coast lookbook pose), the node twin computes it (evaluated
 * on the CPU) and both materials apply it after the grade and before the light.
 *
 * Mutation proofs (sh scripts/dev/mutate.sh, each RED):
 *   N1 the far night term is off (its weight 0)                    src/world/farWater.js
 *   N2 the GLSL patch leaves the term out                          src/world/FarField.jsx
 *   N3 the node twin reads the water band from the wrong height    src/world/farFieldNodeMaterial.js
 *   N4 the node twin's colour leaves the term out                  src/world/farFieldNodeMaterial.js
 */

const FRACTIONS = [0.2, 0.25, 0.48, 0.52, 0.55, 0.6, 0.75, 0.9];

describe('the far water\'s night term', () => {
  it('is the near sea\'s on the far water at every hour: none by day, NIGHT_DESAT at midnight', () => {
    for (const f of FRACTIONS) {
      const frame = sampleMood(0, f);
      expect(farWaterNight(FAR_WATER_Y, frame.sunDir[1]), `fraction ${f}`).toBeCloseTo(nightOf(frame) * NIGHT_DESAT, 6);
    }
    expect(farWaterNight(FAR_WATER_Y, sampleMood(0, 0.75).sunDir[1]), 'SETUP: midnight is not night').toBeCloseTo(NIGHT_DESAT, 6);
  });

  it('lands on every far water vertex and on no far land, seen from the coast lookbook pose', () => {
    seedClimate(12345);
    const c = snapCentre(-60, 40);
    const v = farFieldVertices({
      cx: c.x, cz: c.z, r0: farInnerRadius(4), r1: FAR_OUTER, sample: surfaceBlockAt,
      means: layerMeanLinear(createProceduralVoxelTextures()), skirt: FAR_SKIRT,
    });
    const midnight = sampleMood(0, 0.75).sunDir[1];
    let water = 0, land = 0, landTouched = 0, waterMissed = 0;
    // The skirt row (the last FAR_SECTORS vertices) hangs FAR_SKIRT below the ring's edge in the edge's own colours: a
    // wall at FAR_OUTER, behind the horizon ring's start, that is neither the sea's surface nor the land's.
    const ringEnd = v.positions.length - FAR_SECTORS * 3;
    expect(v.positions[ringEnd + 1], 'SETUP: the last row is not the skirt').toBeCloseTo(v.positions[ringEnd - FAR_SECTORS * 3 + 1] - FAR_SKIRT, 4);
    for (let i = 0; i < ringEnd; i += 3) {
      // The open sea and a river by their colour, a shoal (sand showing through, farField.js SHOAL_M) by its column.
      const isWater = [0, 1, 2].every((k) => Math.abs(v.colors[i + k] - FAR_WATER_LINEAR[k]) < 1e-6)
        || surfaceBlockAt(v.positions[i], v.positions[i + 2]).isWater;
      const t = farWaterNight(v.positions[i + 1], midnight);
      if (isWater) { water++; if (t < NIGHT_DESAT - 1e-6) waterMissed++; } else { land++; if (t > 0) landTouched++; }
    }
    expect(water, 'SETUP: no far sea at the coast').toBeGreaterThan(1000);
    expect(land, 'SETUP: no far land at the coast').toBeGreaterThan(1000);
    expect(waterMissed, 'far water vertices the night misses').toBe(0);
    expect(landTouched, 'far land vertices the night greys').toBe(0);
  });
});

describe('the classic far material', () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  beforeAll(() => {
    const mat = farFieldMaterialFactory()(new W.DataTexture(), new W.Vector2());
    mat.onBeforeCompile(shader);
  });
  it('greys its water after the danger grade and before the light, from the sun it already reads each frame', () => {
    const fs = shader.fragmentShader, main = fs.indexOf('void main');
    const term = fs.indexOf(farWaterNightGlsl().trim(), main);
    expect(term, 'the far water\'s night term is not in the far material').toBeGreaterThan(main);
    expect(term).toBeGreaterThan(fs.indexOf('moodLum', main));
    expect(term).toBeLessThan(fs.indexOf('#include <lights_fragment_begin>', main));
    expect(fs.slice(0, main)).toMatch(/uniform vec3 uSunDir;/);
    expect(fs.slice(0, main)).toMatch(/varying vec3 vWorldPos;/);
    expect(shader.uniforms.uSunDir, 'FarField writes the sun to uSunDir each frame').toBeDefined();
  });
});

describe('the node far material', () => {
  it('computes the term: the near sea\'s night on the far water, nothing up the shore or down the skirt', () => {
    for (const f of FRACTIONS) {
      const sy = sampleMood(0, f).sunDir[1];
      for (const y of [FAR_WATER_Y, FAR_WATER_Y + FAR_WATER_BAND / 2, FAR_WATER_Y + FAR_WATER_BAND, FAR_WATER_Y + 4, FAR_WATER_Y - 30]) {
        expect(evalNode(farWaterNightNode(float(y), float(sy))), `fraction ${f}, height ${y}`).toBeCloseTo(farWaterNight(y, sy), 6);
      }
    }
  });

  it('greys its colour by the term, in both builds, with nothing logged', async () => {
    const material = createFarFieldNodeMaterial(new W.DataTexture(new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE), LOADED_MASK_SIZE, LOADED_MASK_SIZE, W.RedFormat), new W.Vector2());
    const g = new W.BufferGeometry();
    g.setAttribute('position', new W.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('color', new W.BufferAttribute(new Float32Array(9), 3));
    const mesh = new W.Mesh(g, material);
    const scene = new W.Scene();
    scene.add(new W.DirectionalLight(), mesh);
    for (const Builder of [W.GLSLNodeBuilder, W.WGSLNodeBuilder]) {
      const built = await buildNodeMesh(Builder, mesh, scene);
      expect(built.logged, built.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      // The water's height is a literal only the term writes into the program.
      expect(built.fragment, 'the colour node leaves out the far water\'s night term').toContain(FAR_WATER_Y.toString());
    }
  });
});
