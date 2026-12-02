import { describe, it, expect, beforeAll } from 'vitest';
import * as W from 'three/webgpu';
import { MobToonNodeMaterial } from '../../src/render/mobToonNodeMaterial.js';
import { installRim, getToonGradient } from '../../src/render/characterStyle.js';
import { buildNodeMesh, referenceValue } from './_nodeBuild.js';

/**
 * THE MOBS' RIM AND HIT FLASH UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md,
 * step 2). three's WebGPURenderer drops render/characterStyle.js installRim's onBeforeCompile patch, so every mob, the
 * beast and the mascots would lose their fresnel rim, and a hit would not flash. render/mobToonNodeMaterial.js is the
 * same patch as nodes. No GPU here: the material is built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node
 * builders on a box lit as the game lights it (the key light, directional, and the hemisphere), and the programs read.
 */

const sceneWith = (mesh, { key = true } = {}) => {
  const scene = new W.Scene();
  if (key) scene.add(new W.DirectionalLight(0xffffff, 3));
  scene.add(new W.HemisphereLight(0x88aaff, 0x443322, 1), mesh);
  return scene;
};

let material;
const built = {};
beforeAll(async () => {
  material = new MobToonNodeMaterial();
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    const mesh = new W.Mesh(new W.BoxGeometry(1, 1, 1), material);
    built[name] = await buildNodeMesh(Builder, mesh, sceneWith(mesh));
  }
  const bare = new W.Mesh(new W.BoxGeometry(1, 1, 1), new MobToonNodeMaterial());
  built.noKey = await buildNodeMesh(W.WGSLNodeBuilder, bare, sceneWith(bare, { key: false }));
});

describe('the mob toon node material', () => {
  it('is the classic toon\'s two bands, its rim uniforms under installRim\'s names and defaults', () => {
    expect(material.isMeshToonNodeMaterial).toBe(true);
    expect(material.gradientMap).toBe(getToonGradient());
    const classic = installRim(new W.MeshToonMaterial());
    const rim = material.userData.rim;
    // MobToonMaterial, the feedback grammar and the dev bridge write and read `userData.rim.<name>.value`.
    expect(Object.keys(rim).sort()).toEqual(Object.keys(classic.userData.rim).sort());
    for (const [k, v] of Object.entries(classic.userData.rim)) {
      if (v.value?.isColor) expect(rim[k].value.toArray(), k).toEqual(v.value.toArray());
      else expect(rim[k].value, k).toBe(v.value);
    }
  });

  for (const name of ['glsl', 'wgsl']) {
    it(`builds to ${name.toUpperCase()} with nothing logged`, () => {
      expect(built[name].logged, built[name].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(built[name].fragment.length).toBeGreaterThan(0);
    });

    it(`${name.toUpperCase()}: the program reads the rim and the flash of whichever mob it draws`, () => {
      // Two mobs share the program; the second's flash and rim must reach the GPU when it is drawn, not the first's.
      const other = new MobToonNodeMaterial();
      other.userData.rim.uFlash.value = 0.8;
      other.userData.rim.uRimPower.value = 3.5;
      other.userData.rim.uRimStrength.value = 0.25;
      other.userData.rim.uRimColor.value.set('#ff0000');
      expect(other.customProgramCacheKey()).toBe(material.customProgramCacheKey());
      for (const [k, v] of Object.entries(other.userData.rim)) {
        const read = referenceValue(built[name], `userData.rim.${k}.value`, other);
        expect(read, `${k} is not read from the drawn mob`).toBe(v.value);
        expect(referenceValue(built[name], `userData.rim.${k}.value`, material), k).toBe(material.userData.rim[k].value);
      }
    });
  }

  it('never shares a program with a plain toon, either way', () => {
    // A plain toon drawn with the rim program would glow; a mob drawn with a plain toon's would neither glow nor flash.
    expect(material.customProgramCacheKey()).not.toBe(new W.MeshToonNodeMaterial().customProgramCacheKey());
  });

  it('flashes only the band facing the key light, and all of it with no key light', () => {
    // The lit-band test is a step on the key light's direction: one more step in the program with the key than without.
    const steps = (code) => (code.match(/\bstep\s*\(/g) ?? []).length;
    expect(built.noKey.logged).toEqual([]);
    expect(steps(built.wgsl.fragment), 'the flash ignores the key light: a hit would whiten the shadow band too').toBe(steps(built.noKey.fragment) + 1);
  });
});
