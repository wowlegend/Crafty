import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, mod, length, distance, smoothstep,
  positionGeometry, positionLocal, modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import { MOTE_NEAR } from './motePresence.js';
import { MOTE_SWAY_AMP, moteUniformValues } from './moteMaterial.js';

// The light motes' material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so moteMaterial.js's GLSL is
// written here again as nodes, term for term: the drift wrapped in the box round the camera, the sway, the twinkle,
// the billboard quad, the near-camera fade and the soft round glow. Only the WebGPU path imports this module
// (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/**
 * A basic node material that leaves the instanced mesh's matrices alone, as the GLSL did: the seed and phase
 * attributes carry every mote's place, and the identity instance matrices would only cost vertex buffers.
 */
class MoteNodeMaterial extends MeshBasicNodeMaterial {
  setupPosition() {
    return positionLocal;
  }
}

/**
 * The motes' node material, the twin of moteMaterial.js's classic one. Its uniforms are `material.uniforms` under the
 * classic names, as nodes whose `.value` LightMotes writes each frame as it writes the classic ones.
 */
export function createMoteNodeMaterial() {
  const u = Object.fromEntries(Object.entries(moteUniformValues()).map(([k, v]) => [k, uniform(v)]));
  const aSeed = attribute('aSeed', 'vec3');
  const aPhase = attribute('aPhase', 'vec4');
  const rise = aPhase.x;
  const swayFreq = aPhase.y;
  const swayPhase = aPhase.z;

  // Vertical rise, wrapped within the box height; the operand is never negative, so GLSL's and WGSL's mod agree.
  const y = mod(aSeed.y.add(u.uTime.mul(rise)).add(u.uBox.y), u.uBox.y.mul(2)).sub(u.uBox.y);
  const sway = sin(u.uTime.mul(swayFreq).add(swayPhase)).mul(MOTE_SWAY_AMP);
  const swayZ = cos(u.uTime.mul(swayFreq).mul(0.7).add(swayPhase)).mul(MOTE_SWAY_AMP * 0.6);
  const worldCenter = u.uOrigin.add(vec3(aSeed.x.add(sway), y, aSeed.z.add(swayZ)));
  const vTwinkle = varying(float(0.55).add(sin(u.uTime.mul(aPhase.w.add(0.6)).add(aPhase.w.mul(9))).mul(0.45)), 'vTwinkle');

  const sizeVar = aPhase.w.mul(0.8).add(0.6);
  const mv = modelViewMatrix.mul(vec4(worldCenter, 1));
  const vNear = varying(smoothstep(MOTE_NEAR[0], MOTE_NEAR[1], length(mv.xyz)), 'vNear');
  const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(positionGeometry.mul(u.uScale).mul(sizeVar)), mv.w));

  const material = new MoteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.vertexNode = clip;
  // The GLSL's reversed edges, smoothstep(0.5, 0, d), written the way WGSL defines: 1 - smoothstep(0, 0.5, d).
  const a = float(1).sub(smoothstep(0, 0.5, distance(uv(), vec2(0.5))));
  const col = u.uColor.mul(vTwinkle.add(1.1));
  material.fragmentNode = vec4(col, a.mul(a).mul(u.uOpacity).mul(vNear).mul(vTwinkle.mul(0.4).add(0.6)));
  material.uniforms = u;
  material.name = 'light motes (node)';
  return material;
}
