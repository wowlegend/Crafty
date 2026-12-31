import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { MobRealNodeMaterial } from '../../src/render/mobNodeMaterials.js';
import { REAL_RIM, rimUniforms } from '../../src/render/characterStyle.js';
import { buildNodeMesh, referenceValue } from './_nodeBuild.js';

/** THE MONSTERS' EDGE LIGHT AND HIT FLASH (render/mobNodeMaterials.ts). No GPU here: the material is built by three's own two builders on a box lit as the game lights
 *  it, and the programs are read. */

const sceneWith = (mesh, { key = true } = {}) => {
  const scene = new W.Scene();
  if (key) scene.add(new W.DirectionalLight(0xffffff, 3));
  scene.add(new W.HemisphereLight(0x88aaff, 0x443322, 1), mesh);
  return scene;
};

let material;
const built = {};
beforeAll(async () => {
  material = new MobRealNodeMaterial();
  const mesh = new W.Mesh(new W.BoxGeometry(1, 1, 1), material);
  built.keyed = await buildNodeMesh(mesh, sceneWith(mesh));
  const bare = new W.Mesh(new W.BoxGeometry(1, 1, 1), new MobRealNodeMaterial());
  built.noKey = await buildNodeMesh(bare, sceneWith(bare, { key: false }));
});

describe('a body\'s material', () => {
  it('holds its rim under rimUniforms\'s names and defaults', () => {
    const plain = rimUniforms(REAL_RIM);
    const rim = material.userData.rim;
    // The feedback grammar and the dev bridge write and read `userData.rim.<name>.value`.
    expect(Object.keys(rim).sort()).toEqual(Object.keys(plain).sort());
    for (const [k, v] of Object.entries(plain)) {
      if (v.value?.isColor) expect(rim[k].value.toArray(), k).toEqual(v.value.toArray());
      else expect(rim[k].value, k).toBe(v.value);
    }
  });

  it(`builds with nothing logged`, () => {
    expect(built.keyed.logged, built.keyed.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
    expect(built.keyed.fragment.length).toBeGreaterThan(0);
  });

  it(`the program reads the rim and the flash of whichever mob it draws`, () => {
    // Two mobs share the program; the second's flash and rim must reach the GPU when it is drawn, not the first's.
    const other = new MobRealNodeMaterial();
    other.userData.rim.uFlash.value = 0.8;
    other.userData.rim.uRimPower.value = 3.5;
    other.userData.rim.uRimStrength.value = 0.25;
    other.userData.rim.uRimColor.value.set('#ff0000');
    expect(other.customProgramCacheKey()).toBe(material.customProgramCacheKey());
    for (const [k, v] of Object.entries(other.userData.rim)) {
      const read = referenceValue(built.keyed, `userData.rim.${k}.value`, other);
      expect(read, `${k} is not read from the drawn mob`).toBe(v.value);
      expect(referenceValue(built.keyed, `userData.rim.${k}.value`, material), k).toBe(material.userData.rim[k].value);
    }
  });

  it('never shares a program with a plain material, either way', () => {
    // A plain one drawn with the rim program would glow; a mob drawn with a plain one's would neither glow nor flash.
    expect(material.customProgramCacheKey()).not.toBe(new W.MeshStandardNodeMaterial().customProgramCacheKey());
  });

  it('flashes only the band facing the key light, and all of it with no key light', () => {
    // The lit-band test is a step on the key light's direction: one more step in the program with the key than without.
    const steps = (code) => (code.match(/\bstep\s*\(/g) ?? []).length;
    expect(built.noKey.logged).toEqual([]);
    expect(steps(built.keyed.fragment), 'the flash ignores the key light: a hit would whiten the shadow band too').toBe(steps(built.noKey.fragment) + 1);
  });
});
