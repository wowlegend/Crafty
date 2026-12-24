// tracksLook.ts: how a print in snow or sand looks: a hollow with a rim that was pressed up round it, lit as the ground it is in.
import * as THREE from 'three';
import { MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, mix, normalize, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { cloudShadeNode, landGradeNode } from '../render/landNodes.ts';
import { cloudCoverRef, moodRef, sunDirRef } from '../render/mood.ts';
import { hexLinear } from '../world/farPalette.ts';
import { painted } from '../render/ahead/ahead.ts';
import { FEET, REACH, SIDE } from '../render/ahead/tracksSheet.ts';

export { FEET, type Foot } from '../render/ahead/tracksSheet.ts';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';

function prints() {
  const t = painted('tracks', SIDE * FEET.length, SIDE);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  return t;
}

/** The game's seconds, which age a print. */
export const tracksNow = uniform(0);
const c3 = (hex: string) => vec3(...hexLinear(hex));

export function tracksMaterial() {
  const at = attribute<'vec4'>('stamp', 'vec4'), lie = attribute<'vec4'>('lie', 'vec4'), of = attribute<'vec4'>('made', 'vec4');
  // `stamp`: where, and when it was made; `lie`: the way it points, and the ground's slope; `made`: half its size, the foot, 1 in snow and 0 in sand, how long it stays.
  const up = normalize(vec3(lie.z, 1, lie.w)), ahead = normalize(vec3(lie.x, lie.z.mul(lie.x).add(lie.w.mul(lie.y)).negate(), lie.y)), across = ahead.cross(up);
  const p = positionGeometry.xy, world = varying(at.xyz.add(across.mul(p.x).add(ahead.mul(p.y)).mul(of.x.mul(REACH)))) as unknown as Vec3;
  const age = (tracksNow as unknown as Float).sub(at.w), left = varying(smoothstep(of.w, of.w.mul(0.45), age));
  const print = texture(prints(), varying(vec2(p.x.mul(0.5).add(0.5).add(of.y).div(FEET.length), p.y.mul(0.5).add(0.5)))) as unknown as Vec4;
  const snow = varying(of.z), side = varying(across) as unknown as Vec3, on = varying(ahead) as unknown as Vec3, n = varying(up) as unknown as Vec3;
  const m = new MeshLambertNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.name = 'tracks';
  m.userData.openSky = true; // render/skyLightNode.ts
  m.positionNode = world;
  // As it fills up it grows shallow, and only then is gone.
  const lean = print.xy.mul(2).sub(1).mul(left).mul(mix(float(1.3), float(1.7), snow));
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(n.add(side.mul(lean.x)).add(on.mul(lean.y)), 0)).xyz);
  const mood = uniform(0).onRenderUpdate(() => moodRef.current) as unknown as Float;
  // Snow is one white. Sand has the colour of the hill it lies on, so there the print only darkens what is under it, and its rim is a dry dust over that.
  const deep = print.z.mul(left), ground = mix(c3('#DDC296'), c3('#EAF2FF'), snow), shade = mix(vec3(0.2, 0.15, 0.13), vec3(0.27, 0.42, 0.74), snow);
  m.colorNode = vec4(landGradeNode(ground.mul(mix(vec3(1), shade, deep)), mood), 1);
  m.opacityNode = print.w.mul(smoothstep(0, 0.35, left)).mul(mix(mix(float(0.24), float(0.8), smoothstep(0.1, 0.7, deep)), float(0.9), snow));
  const sun = uniform(sunDirRef.current).onRenderUpdate(() => sunDirRef.current) as unknown as Vec3, cover = uniform(1).onRenderUpdate(() => cloudCoverRef.current) as unknown as Float;
  const cloud = cloudShadeNode(world, sun, null, cover);
  m.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(cloud)) as unknown as () => Node; // called with the shadow
  return m;
}
