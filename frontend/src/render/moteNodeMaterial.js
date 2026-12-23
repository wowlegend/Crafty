import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, mod, mix, length, distance, smoothstep,
  positionGeometry, positionLocal, modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import { MOTE_NEAR } from './motePresence.js';
import { groundNode } from './groundMapNode.js';
import { MOTE_SWAY_AMP, moteUniformValues } from './moteMaterial.js';

// The light motes' material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so moteMaterial.js's GLSL is
// written here as nodes: the drift wrapped in the box round the camera, the sway, the billboard quad and the
// near-camera fade are its own; the blink, the hot core and keeping to the ground are this renderer's alone. Only the WebGPU path imports this module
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
  // Each blinks in its own time: a slow swell of light, then dark.
  const pulse = sin(u.uTime.mul(aPhase.w.mul(0.9).add(0.7)).add(aPhase.w.mul(37)));
  // They keep to the grass and the low boughs; one adrift over a valley, or in the sky, is not lit.
  const over = worldCenter.y.sub(groundNode(worldCenter.xz));
  const low = smoothstep(-0.2, 0.25, over).mul(float(1).sub(smoothstep(2.4, 4.6, over)));
  const vTwinkle = varying(smoothstep(-0.35, 0.9, pulse).mul(low), 'vTwinkle');

  const sizeVar = aPhase.w.mul(0.1).add(0.13);
  const mv = modelViewMatrix.mul(vec4(worldCenter, 1));
  const vNear = varying(smoothstep(MOTE_NEAR[0], MOTE_NEAR[1], length(mv.xyz)), 'vNear');
  const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(positionGeometry.mul(u.uScale).mul(sizeVar)), mv.w));

  const material = new MoteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.vertexNode = clip;
  const d = distance(uv(), vec2(0.5)).mul(2);
  const core = float(1).sub(smoothstep(0.05, 0.2, d));
  const glow = float(1).sub(smoothstep(0, 1, d));
  const col = mix(u.uColor, vec3(1, 1, 0.8), core).mul(core.mul(5).add(1.4));
  material.colorNode = vec4(col, glow.mul(glow).mul(0.7).add(core).min(1).mul(u.uOpacity).mul(vNear).mul(vTwinkle));
  material.uniforms = u;
  material.name = 'light motes (node)';
  return material;
}
