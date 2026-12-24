import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, floor, mix, length, distance, smoothstep,
  positionGeometry, positionLocal, modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import { FIREFLY_COLOR, MOTE_NEAR } from './motePresence.ts';
import { groundEasedNode } from './groundMapNode.ts';
import type { UniformOf } from '../types/nodes.ts';

// The light motes' material (render/LightMotes.tsx): the drift wrapped in a square round the camera, the sway, the blink, the billboard quad
// and the near-camera fade, all on the card.

/** The motes' box half-extents (metres): the cloud wraps in it, centred on the camera. */
export const MOTE_BOX = { w: 46, h: 26, d: 46 } as const;

/** Lateral sway amplitude (m). */
const MOTE_SWAY_AMP = 1.6;

/** The uniforms' starting values, under the names LightMotes writes each frame. */
function moteUniformValues() {
  return {
    uTime: 0,
    uOrigin: new THREE.Vector3(),
    uBox: new THREE.Vector3(MOTE_BOX.w, MOTE_BOX.h, MOTE_BOX.d),
    // KNOB (mote SIZE): base world-space quad scale (0.5 plane * this). Per-mote variance
    // (0.6..1.4x) applied in the vertex shader for depth. ~2.2 reads as soft warm BOKEH at
    // the 20-40m distances of the diorama view (verified live against the bright explore sky
    // — smaller is invisible because additive over a bright sky needs area to register).
    // Lower for finer dust, raise for chunkier orbs. THIS is the main "presence" lever.
    uScale: 2.2,
    uColor: new THREE.Color(FIREFLY_COLOR),
    uOpacity: 0,
  };
}

type MoteValues = ReturnType<typeof moteUniformValues>;

/** Leaves the instanced mesh's matrices alone: the seed and phase attributes carry every mote's place, and the identity instance matrices would
 *  only cost vertex buffers. */
export class PlacedByItself extends MeshBasicNodeMaterial {
  override setupPosition() {
    return positionLocal;
  }
}

/** The side of the square round the camera they fill, metres. */
const FIELD = 34;

/** Its uniforms are `material.uniforms`, whose `.value` LightMotes writes each frame. */
export function makeMoteMaterial() {
  const u = Object.fromEntries(Object.entries(moteUniformValues()).map(([k, v]) => [k, uniform(v as never)])) as unknown as { [K in keyof MoteValues]: UniformOf<MoteValues[K]> };
  const aSeed = attribute('aSeed', 'vec3');
  const aPhase = attribute('aPhase', 'vec4');
  const rise = aPhase.x;
  const swayFreq = aPhase.y;
  const swayPhase = aPhase.z;

  // They live in the world, not on the camera: a square round it, which each leaves on one side to come in on the other,
  // and hang over the grass there, rising and sinking a little. Where the ground is not known none is lit.
  const sway = vec2(sin(u.uTime.mul(swayFreq).add(swayPhase)), cos(u.uTime.mul(swayFreq).mul(0.7).add(swayPhase)).mul(0.6)).mul(MOTE_SWAY_AMP);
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

  const material = new PlacedByItself({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.vertexNode = clip;
  const d = distance(uv(), vec2(0.5)).mul(2);
  const core = float(1).sub(smoothstep(0.05, 0.2, d));
  const glow = float(1).sub(smoothstep(0, 1, d));
  const col = mix(u.uColor, vec3(1, 1, 0.8), core).mul(core.mul(5).add(1.4));
  material.colorNode = vec4(col, glow.mul(glow).mul(0.7).add(core).min(1).mul(u.uOpacity).mul(vNear).mul(vTwinkle));
  material.name = 'light motes';
  return Object.assign(material, { uniforms: u });
}
