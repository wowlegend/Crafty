import { MeshStandardNodeMaterial, MeshToonNodeMaterial } from 'three/webgpu';
import { materialReference, vec3, vec4, float, pow, dot, clamp, mix, step, normalize, normalView, positionViewDirection, lightTargetDirection } from 'three/tsl';
import * as THREE from 'three';
import { getToonGradient, REAL_RIM, RIM } from './characterStyle.js';

// The mob toon material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so characterStyle.js
// installRim's GLSL patch is written here again as nodes: the fresnel rim and the contact flash on the band facing the
// key light. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of
// the boot bundle.

/**
 * A toon node material with the shared two-band gradient and installRim's rim and flash. Its uniforms are
 * `userData.rim`, under installRim's names and in its shape, whose `.value` MobToonMaterial, the feedback grammar and
 * the dev bridge write and read as they do the classic ones.
 *
 * three shares one program among materials whose cache keys match, and a node made in setupOutput is not in that key.
 * So the program reads each value through a material reference, which three points at the drawn material before each
 * draw, as it does a toon's colour: every mob shares the one program and flashes on its own. The key carries the rim,
 * so no plain toon ever draws with this program, nor this material with a plain toon's.
 *
 * The GLSL added both after fog, at the very end of the program, so they go in after setupOutput's fog here; the
 * renderer's tone mapping comes after them in this pipeline (it runs once on the frame), where the GLSL's came before.
 */
export class MobToonNodeMaterial extends MeshToonNodeMaterial {
  constructor() {
    super();
    this.gradientMap = getToonGradient();
    this.userData.rim = rimUniforms(RIM);
  }

  customProgramCacheKey() {
    return `${super.customProgramCacheKey()}|mobToonRim`;
  }

  setupOutput(builder, outputNode) {
    return withRim(builder, super.setupOutput(builder, outputNode));
  }
}

/** The realistic body's twin (render/MobRealMaterial.jsx): the same rim and flash on a physically lit surface. */
export class MobRealNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.userData.rim = rimUniforms(REAL_RIM);
    this.userData.told = [REAL_RIM.strength, REAL_RIM.told];
  }

  customProgramCacheKey() {
    return `${super.customProgramCacheKey()}|mobRealRim`;
  }

  /** The sky it mirrors is the scene's own sky light (render/skyLightNode.ts), not the painted one the WebGL material wears. */
  setupEnvironment() { return null; }

  setupOutput(builder, outputNode) {
    return withRim(builder, super.setupOutput(builder, outputNode));
  }
}

function rimUniforms({ color, power, strength }) {
  return {
    uRimColor: { value: new THREE.Color(color) },
    uRimPower: { value: power },
    uRimStrength: { value: strength },
    uFlash: { value: 0 },
  };
}

function withRim(builder, out) {
  const ref = (name, type) => materialReference(`userData.rim.${name}.value`, type);
  const uRimColor = ref('uRimColor', 'color');
  const uRimPower = ref('uRimPower', 'float');
  const uRimStrength = ref('uRimStrength', 'float');
  const uFlash = ref('uFlash', 'float');
  const rimDot = float(1).sub(clamp(dot(normalize(normalView), positionViewDirection), 0, 1));
  const lit = out.rgb.add(uRimColor.mul(pow(rimDot, uRimPower)).mul(uRimStrength));
  // The band facing the key light: the scene's first directional light, as the GLSL's directionalLights[0]. With none,
  // the whole surface flashes, as the GLSL's NUM_DIR_LIGHTS == 0 branch did.
  const key = builder.lightsNode?.getLights().find((l) => l.isDirectionalLight);
  const fgLit = key ? step(0, dot(normalView, lightTargetDirection(key))) : float(1);
  return vec4(mix(lit, vec3(1), uFlash.mul(fgLit)), out.a);
}
