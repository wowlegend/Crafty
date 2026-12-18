import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { fog, float, positionWorld, positionView } from 'three/tsl';
import { createHeightFogNode, heightFogFactorNode } from '../../src/render/heightFogNode.js';
import { FOG_SEA_LEVEL, FOG_HEIGHT_FALLOFF, FOG_RESIDUAL } from '../../src/render/heightFog.js';
import { evalNode } from './_nodeEval.js';
import { buildNodeMesh } from './_nodeBuild.js';

/**
 * THE VALLEY MIST UNDER THE WEBGPU RENDERER.
 * three's WebGPU renderer builds scene.fog as plain FogExp2 distance fog (three r187 NodeManager.updateFog): it never
 * compiles the fog ShaderChunks render/Atmosphere.jsx patches with the height term, so it alone would fog every height
 * as hard as the valley floor and draw the far land far whiter than WebGL does. render/heightFogNode.js gives it the same fog
 * as a node. No GPU here: the factor is evaluated on the CPU (tests/gates/_nodeEval.js) against the patched GLSL's sum,
 * and the node is built into a fogged material by three's GLSL and WGSL node builders.
 *
 * Mutation proofs (sh scripts/dev/mutate.sh, each RED):
 *   H1 the height term's floor is 1 (no thinning high up)        src/render/heightFogNode.js
 *   H2 the scene node reads the view's Y, not the world's         src/render/heightFogNode.js
 *   H3 the renderer installs no height fog node                   src/render/webgpuRenderer.js
 *   H4 Atmosphere sets no fog node beside the scene's fog         src/render/Atmosphere.jsx
 */

// The patched GLSL fog_fragment (render/Atmosphere.jsx installHeightFog), in JS.
const glslFog = (density, depth, y) => {
  const heightT = Math.min(1, Math.max(0, (y - FOG_SEA_LEVEL) / FOG_HEIGHT_FALLOFF));
  return (1 - Math.exp(-density * density * depth * depth)) * (1 + (FOG_RESIDUAL - 1) * heightT);
};

const HEIGHTS = [0, 40, FOG_SEA_LEVEL, 70, FOG_SEA_LEVEL + FOG_HEIGHT_FALLOFF, 140, 400];
const DEPTHS = [10, 200, 900, 2400];
const DENSITIES = [0.0015, 0.006];

describe('the height fog factor', () => {
  it('is the WebGL fog: distance fog times the height term, at every height, depth and density', () => {
    for (const d of DENSITIES) for (const z of DEPTHS) for (const y of HEIGHTS) {
      const got = evalNode(heightFogFactorNode(float(d), float(z), float(y)));
      expect(got, `density ${d}, depth ${z}, height ${y}`).toBeCloseTo(glslFog(d, z, y), 6);
    }
  });

  it('fogs high land FOG_RESIDUAL as hard as the valley floor at the same distance', () => {
    const at = (y) => evalNode(heightFogFactorNode(float(0.0015), float(900), float(y)));
    expect(at(40), 'SETUP: no fog at 900 m').toBeGreaterThan(0.5);
    expect(at(140) / at(40)).toBeCloseTo(FOG_RESIDUAL, 6);
  });
});

describe('the scene fog node', () => {
  const sceneFog = new W.FogExp2(0x9ab4d0, 0.004);
  const node = createHeightFogNode(sceneFog);
  const factorAt = (depth, y) => evalNode(node.rawInputs[1], new Map([[positionView, { z: -depth }], [positionWorld, { y }]]));

  it('mixes toward the scene fog\'s colour by the height fog factor, at the fragment\'s world height and view depth', () => {
    expect(node.shaderNode, 'not three\'s fog()').toBe(fog(float(0), float(0)).shaderNode);
    const color = node.rawInputs[0];
    expect([color.property, color.object]).toEqual(['color', sceneFog]);
    for (const z of DEPTHS) for (const y of HEIGHTS) expect(factorAt(z, y), `depth ${z}, height ${y}`).toBeCloseTo(glslFog(0.004, z, y), 6);
  });

  it('reads the density live, as the mood writes it each frame', () => {
    const before = factorAt(900, 140);
    sceneFog.density = 0.002;
    try {
      expect(factorAt(900, 140)).toBeCloseTo(glslFog(0.002, 900, 140), 6);
      expect(factorAt(900, 140)).not.toBeCloseTo(before, 3);
    } finally {
      sceneFog.density = 0.004;
    }
  });

  describe('built into a fogged material', () => {
    const built = {};
    beforeAll(async () => {
      for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
        const mk = () => new W.Mesh(new W.BoxGeometry(), new W.MeshStandardNodeMaterial());
        const scene = new W.Scene();
        scene.add(new W.DirectionalLight());
        built[name] = await buildNodeMesh(Builder, mk(), scene, undefined, { fogNode: createHeightFogNode(sceneFog) });
        built[`${name}-plain`] = await buildNodeMesh(Builder, mk(), scene);
      }
    });
    for (const name of ['glsl', 'wgsl']) {
      it(`${name.toUpperCase()}: builds with nothing logged, and the fog is in the program`, () => {
        expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
        expect(built[name].fragment, 'the fog node was not drawn').not.toBe(built[`${name}-plain`].fragment);
      });
    }
  });
});
