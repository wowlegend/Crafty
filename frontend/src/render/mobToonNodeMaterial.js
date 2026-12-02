import { MeshToonNodeMaterial } from 'three/webgpu';
import { uniform, vec3, vec4, float, pow, dot, clamp, mix, step, normalize, normalView, positionViewDirection, lightTargetDirection } from 'three/tsl';
import * as THREE from 'three';
import { getToonGradient, RIM } from './characterStyle.js';

// The mob toon material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so characterStyle.js
// installRim's GLSL patch is written here again as nodes: the fresnel rim and the contact flash on the band facing the
// key light. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of
// the boot bundle.

/**
 * A toon node material with the shared two-band gradient and installRim's rim and flash. Its uniforms are
 * `userData.rim`, under installRim's names, as nodes whose `.value` MobToonMaterial, the feedback grammar and the dev
 * bridge write and read as they do the classic ones.
 *
 * The GLSL added both after fog, at the very end of the program, so they go in after setupOutput's fog here; the
 * renderer's tone mapping comes after them in this pipeline (it runs once on the frame), where the GLSL's came before.
 */
export class MobToonNodeMaterial extends MeshToonNodeMaterial {
  constructor() {
    super();
    this.gradientMap = getToonGradient();
    this.userData.rim = {
      uRimColor: uniform(new THREE.Color(RIM.color)),
      uRimPower: uniform(RIM.power),
      uRimStrength: uniform(RIM.strength),
      uFlash: uniform(0),
    };
  }

  setupOutput(builder, outputNode) {
    const out = super.setupOutput(builder, outputNode);
    const { uRimColor, uRimPower, uRimStrength, uFlash } = this.userData.rim;
    const rimDot = float(1).sub(clamp(dot(normalize(normalView), positionViewDirection), 0, 1));
    const lit = out.rgb.add(uRimColor.mul(pow(rimDot, uRimPower)).mul(uRimStrength));
    // The band facing the key light: the scene's first directional light, as the GLSL's directionalLights[0]. With none,
    // the whole surface flashes, as the GLSL's NUM_DIR_LIGHTS == 0 branch did.
    const key = builder.lightsNode?.getLights().find((l) => l.isDirectionalLight);
    const fgLit = key ? step(0, dot(normalView, lightTargetDirection(key))) : float(1);
    return vec4(mix(lit, vec3(1), uFlash.mul(fgLit)), out.a);
  }
}
