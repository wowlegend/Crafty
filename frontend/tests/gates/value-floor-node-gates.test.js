import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { HAND_VALUE_FLOOR, installValueFloor } from '../../src/render/valueFloor.js';
import { buildNodeMesh, referenceValue } from './_nodeBuild.js';

/** THE HANDS' VALUE FLOOR (render/valueFloor.ts): the gauntlets, the held block and the sword never go near black at midnight. No GPU here: a floored physical material and a
 *  floored standard one are built by three's own two builders under a key light, and the programs are read. */

const FLOOR = /max\(\s*\w+\.xyz,\s*\(\s*DiffuseColor\.xyz \* vec3(<f32>)?\(\s*(object\.)?nodeUniform\d+\s*\)\s*\)\s*\)/;
const FLOOR_REF = 'userData.valueFloor.value';

const plastic = () => installValueFloor(new W.MeshPhysicalMaterial({ color: '#E8963A', map: new W.DataTexture() }), HAND_VALUE_FLOOR);
const standard = () => installValueFloor(new W.MeshStandardMaterial({ color: '#dcdcdc', metalness: 0.95, roughness: 0.08, emissive: '#204060', emissiveIntensity: 0.15 }), HAND_VALUE_FLOOR);

const built = {};
const mats = {};
beforeAll(async () => {
  for (const [kind, make] of [['plastic', plastic], ['standard', standard]]) {
    mats[kind] = make();
    const mesh = new W.Mesh(new W.BoxGeometry(), mats[kind]);
    const scene = new W.Scene();
    scene.add(new W.DirectionalLight(), mesh);
    built[kind] = await buildNodeMesh(mesh, scene);
  }
});

describe('the value floor', () => {
  it('is the node material three would make of the plain one, every setting carried over', () => {
    const t = mats.plastic;
    expect(t.isNodeMaterial && t.isMeshPhysicalNodeMaterial).toBe(true);
    expect(t.color.getHexString()).toBe('e8963a');
    expect(t.map).toBeInstanceOf(W.DataTexture);
    const s = mats.standard;
    expect(s.isMeshStandardNodeMaterial).toBe(true);
    expect([s.color.getHexString(), s.metalness, s.roughness, s.emissive.getHexString(), s.emissiveIntensity]).toEqual(['dcdcdc', 0.95, 0.08, '204060', 0.15]);
  });

  it('keeps the floor at userData.valueFloor.value, and floors only lit materials', () => {
    expect(plastic().userData.valueFloor.value).toBe(HAND_VALUE_FLOOR);
    expect(() => installValueFloor(new W.MeshBasicMaterial(), 0.4), 'an unlit material has no light to floor').toThrow(/no light to floor/);
  });

  it('never shares a program with a plain material of its kind, either way', () => {
    // A plain one drawn with the floored program would be floored; a gauntlet drawn with a plain one's would go black.
    expect(mats.plastic.customProgramCacheKey()).not.toBe(new W.MeshPhysicalNodeMaterial().customProgramCacheKey());
    expect(mats.standard.customProgramCacheKey()).not.toBe(new W.MeshStandardNodeMaterial().customProgramCacheKey());
  });

  for (const kind of ['plastic', 'standard']) {
    it(`${kind}: builds with nothing logged, and its light never falls below the albedo times the floor`, () => {
      expect(built[kind].logged, built[kind].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[kind].fragment, 'no floor on the light').toMatch(FLOOR);
      // The floor is read from whichever floored material the shared program draws, live.
      expect(referenceValue(built[kind], FLOOR_REF, mats[kind]), 'the floor is not read from the material').toBe(HAND_VALUE_FLOOR);
      const other = (kind === 'plastic' ? plastic : standard)();
      other.userData.valueFloor.value = 0.7;
      expect(other.customProgramCacheKey()).toBe(mats[kind].customProgramCacheKey());
      expect(referenceValue(built[kind], FLOOR_REF, other), 'a second floored material reads the first one\'s floor').toBe(0.7);
    });
  }
});
