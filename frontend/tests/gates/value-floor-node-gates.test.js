import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { installValueFloorNode } from '../../src/render/valueFloorNode.js';
import { HAND_VALUE_FLOOR, installValueFloor } from '../../src/render/valueFloor.js';
import { buildNodeMesh, referenceValue } from './_nodeBuild.js';

/**
 * THE HANDS' VALUE FLOOR UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2).
 * three's WebGPURenderer does not run onBeforeCompile, so render/valueFloor.js's patch was dropped under the flag and
 * the gauntlets, the held block and the sword went near black at midnight. render/valueFloorNode.js makes the node
 * material three would, with the floor on its light. No GPU here: a floored toon (the gauntlets, the held block) and a
 * floored standard (the sword) are built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders under a key
 * light, and the programs are read.
 */

const FLOOR = /max\(\s*\w+\.xyz,\s*\(\s*DiffuseColor\.xyz \* vec3(<f32>)?\(\s*(object\.)?nodeUniform\d+\s*\)\s*\)\s*\)/;
const FLOOR_REF = 'userData.valueFloor.value';

const toon = () => installValueFloorNode(new W.MeshToonMaterial({ color: '#E8963A', gradientMap: new W.DataTexture() }), HAND_VALUE_FLOOR);
const standard = () => installValueFloorNode(new W.MeshStandardMaterial({ color: '#dcdcdc', metalness: 0.95, roughness: 0.08, emissive: '#204060', emissiveIntensity: 0.15 }), HAND_VALUE_FLOOR);

const built = {};
const mats = {};
beforeAll(async () => {
  for (const [kind, make] of [['toon', toon], ['standard', standard]]) {
    mats[kind] = make();
    for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
      const mesh = new W.Mesh(new W.BoxGeometry(), mats[kind]);
      const scene = new W.Scene();
      scene.add(new W.DirectionalLight(), mesh);
      built[`${kind}-${name}`] = await buildNodeMesh(Builder, mesh, scene);
    }
  }
});

describe('the value floor node twin', () => {
  it('is the node material three would make from the classic one, every setting carried over', () => {
    const t = mats.toon;
    expect(t.isNodeMaterial && t.isMeshToonNodeMaterial).toBe(true);
    expect(t.color.getHexString()).toBe('e8963a');
    expect(t.gradientMap).toBeInstanceOf(W.DataTexture);
    const s = mats.standard;
    expect(s.isMeshStandardNodeMaterial).toBe(true);
    expect([s.color.getHexString(), s.metalness, s.roughness, s.emissive.getHexString(), s.emissiveIntensity]).toEqual(['dcdcdc', 0.95, 0.08, '204060', 0.15]);
  });

  it('keeps the floor at userData.valueFloor.value, as the classic patch does, and floors only lit materials', () => {
    expect(toon().userData.valueFloor.value).toBe(HAND_VALUE_FLOOR);
    expect(() => installValueFloorNode(new W.MeshBasicMaterial(), 0.4), 'an unlit material has no light to floor').toThrow(/no node twin/);
  });

  it('never shares a program with a plain material of its kind, either way', () => {
    // A plain toon drawn with the floored program would be floored; a gauntlet drawn with a plain toon's would go black.
    expect(mats.toon.customProgramCacheKey()).not.toBe(new W.MeshToonNodeMaterial().customProgramCacheKey());
    expect(mats.standard.customProgramCacheKey()).not.toBe(new W.MeshStandardNodeMaterial().customProgramCacheKey());
  });

  it('is not the default: the WebGL renderer keeps the classic patch', () => {
    const m = installValueFloor(new W.MeshToonMaterial());
    expect(m.isNodeMaterial).toBeFalsy();
    expect(m.userData.valueFloor.value).toBe(HAND_VALUE_FLOOR);
  });

  for (const kind of ['toon', 'standard']) {
    for (const name of ['glsl', 'wgsl']) {
      const key = `${kind}-${name}`;
      it(`${kind}, ${name.toUpperCase()}: builds with nothing logged, and its light never falls below the albedo times the floor`, () => {
        expect(built[key].logged, built[key].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
        expect(built[key].fragment, 'no floor on the light').toMatch(FLOOR);
        // The floor is read from whichever floored material the shared program draws, live.
        expect(referenceValue(built[key], FLOOR_REF, mats[kind]), 'the floor is not read from the material').toBe(HAND_VALUE_FLOOR);
        const other = (kind === 'toon' ? toon : standard)();
        other.userData.valueFloor.value = 0.7;
        expect(other.customProgramCacheKey()).toBe(mats[kind].customProgramCacheKey());
        expect(referenceValue(built[key], FLOOR_REF, other), 'a second floored material reads the first one\'s floor').toBe(0.7);
      });
    }
  }
});
