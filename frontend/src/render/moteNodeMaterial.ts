import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, floor, mix, dot, length, distance, smoothstep,
  positionGeometry, positionLocal, modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import { MOTE_NEAR } from './motePresence.js';
import { groundEasedNode } from './groundMapNode.ts';
import { MOTE_SWAY_AMP, moteUniformValues, type MoteValues } from './moteMaterial.ts';
import type { Float, UniformOf } from '../types/nodes.ts';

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
  override setupPosition() {
    return positionLocal;
  }
}

/** The side of the square round the camera they fill, metres. */
const FIELD = 34;

const nodesOf = (values: MoteValues) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, uniform(v as never)])) as unknown as { [K in keyof MoteValues]: UniformOf<MoteValues[K]> };
type Uniforms = ReturnType<typeof nodesOf>;
const swayOf = (u: Uniforms, freq: Float, phase: Float) => vec2(sin(u.uTime.mul(freq).add(phase)), cos(u.uTime.mul(freq).mul(0.7).add(phase)).mul(0.6)).mul(MOTE_SWAY_AMP);

/**
 * The motes' node material, the twin of moteMaterial.js's classic one. Its uniforms are `material.uniforms` under the
 * classic names, as nodes whose `.value` LightMotes writes each frame as it writes the classic ones.
 */
export function createMoteNodeMaterial() {
  const u = nodesOf(moteUniformValues());
  const aSeed = attribute('aSeed', 'vec3');
  const aPhase = attribute('aPhase', 'vec4');
  const rise = aPhase.x;
  const swayFreq = aPhase.y;
  const swayPhase = aPhase.z;

  // They live in the world, not on the camera: a square round it, which each leaves on one side to come in on the other,
  // and hang over the grass there, rising and sinking a little. Where the ground is not known none is lit.
  const sway = swayOf(u, swayFreq, swayPhase);
  const place = aSeed.xz.div(u.uBox.xz).mul(0.5).add(0.5).mul(FIELD).sub(u.uOrigin.xz);
  const xz = place.sub(floor(place.div(FIELD)).mul(FIELD)).sub(FIELD / 2).add(u.uOrigin.xz).add(sway).toVar();
  const ground = groundEasedNode(xz).toVar();
  const hang = aSeed.y.div(u.uBox.y).mul(0.5).add(0.5);
  const y = ground.add(hang.mul(hang).mul(3.4)).add(sin(u.uTime.mul(rise).add(swayPhase.mul(3))).mul(0.45)).add(0.55);
  const worldCenter = vec3(xz.x, y, xz.y);
  // Each blinks in its own time: a slow swell of light, then dark.
  const pulse = sin(u.uTime.mul(aPhase.w.mul(0.9).add(0.7)).add(aPhase.w.mul(37)));
  const known = smoothstep(-100, 0, ground).mul(float(1).sub(smoothstep(FIELD * 0.36, FIELD * 0.5, distance(xz, u.uOrigin.xz))));
  const vTwinkle = varying(smoothstep(-0.35, 0.9, pulse).mul(known), 'vTwinkle');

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
  material.name = 'light motes (node)';
  return Object.assign(material, { uniforms: u });
}

/** The mist's (render/moteMaterial.ts makeMistMaterial): moteMaterial.ts's GLSL as it stands there, about its own middle. It lies in the space of
 *  the body it is hung on, so there is no square to wrap in and no ground to ask for; and it thins out down to `floor`, where the ground would cut
 *  the puffs off in straight lines. */
export function createMistNodeMaterial(floor: number) {
  const u = nodesOf(moteUniformValues());
  const aSeed = attribute('aSeed', 'vec3'), aPhase = attribute('aPhase', 'vec4');
  const sway = swayOf(u, aPhase.y, aPhase.z);
  const twinkle = varying(sin(u.uTime.mul(aPhase.w.add(0.6)).add(aPhase.w.mul(9))).mul(0.45).add(0.55), 'vTwinkle');
  const mv = modelViewMatrix.mul(vec4(aSeed.add(vec3(sway.x, u.uTime.mul(aPhase.x), sway.y)), 1));
  const near = varying(smoothstep(MOTE_NEAR[0], MOTE_NEAR[1], length(mv.xyz)), 'vNear');
  const corner = positionGeometry.mul(u.uScale).mul(aPhase.w.mul(0.8).add(0.6));
  const up = modelViewMatrix.mul(vec4(0, 1, 0, 0)).xyz; // the body's own up, as long as it is scaled
  const high = varying(aSeed.y.add(dot(up, corner).div(dot(up, up))).sub(floor), 'vHigh');
  const material = new MoteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.vertexNode = cameraProjectionMatrix.mul(vec4(mv.xyz.add(corner), mv.w));
  const soft = float(1).sub(smoothstep(0, 0.5, distance(uv(), vec2(0.5))));
  material.colorNode = vec4(u.uColor.mul(twinkle.add(1.1)), soft.mul(soft).mul(u.uOpacity).mul(near).mul(smoothstep(0, 0.7, high)).mul(twinkle.mul(0.4).add(0.6)));
  material.name = 'mist (node)';
  return Object.assign(material, { uniforms: u });
}
