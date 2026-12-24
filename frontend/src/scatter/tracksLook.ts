// tracksLook.ts: how a print in snow or sand looks: a hollow with a rim that was pressed up round it, lit as the ground it is in.
import * as THREE from 'three';
import { MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, mix, normalize, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { cloudShadeNode, landGradeNode } from '../render/landNodes.ts';
import { cloudCoverRef, moodRef, sunDirRef } from '../render/mood.ts';
import { hexLinear } from '../world/farPalette.ts';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';

/** What made it: a boot, a paw, a cloven hoof, the point of a thin leg. */
export const FEET = ['boot', 'paw', 'hoof', 'point'] as const;
export type Foot = (typeof FEET)[number];
/** Each foot as rounds pressed into the ground: middle and half-widths, across and along, in halves of its length. */
const PRESSED: Readonly<Record<Foot, readonly (readonly [number, number, number, number])[]>> = {
  boot: [[0.03, 0.34, 0.37, 0.6], [0, -0.1, 0.24, 0.5], [-0.02, -0.66, 0.29, 0.33]],
  paw: [[0, -0.32, 0.46, 0.38], [-0.58, 0.18, 0.19, 0.27], [-0.22, 0.56, 0.2, 0.3], [0.22, 0.56, 0.2, 0.3], [0.58, 0.18, 0.19, 0.27]],
  hoof: [[-0.25, 0, 0.2, 0.78], [0.25, 0, 0.2, 0.78]],
  point: [[0, 0, 0.5, 0.62]],
};
const SIDE = 96, REACH = 1.5;

/** The four feet side by side: which way the print slopes, across and along; how deep; and how much of the ground it has changed. */
function paint() {
  const w = SIDE * FEET.length, high = new Float32Array(w * SIDE), hollow = new Float32Array(w * SIDE), changed = new Float32Array(w * SIDE), px = new Uint8Array(w * SIDE * 4);
  FEET.forEach((foot, f) => {
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
      const x = ((i + 0.5) / SIDE * 2 - 1) * REACH, z = ((j + 0.5) / SIDE * 2 - 1) * REACH, o = j * w + f * SIDE + i;
      // Loose ground never breaks along a clean line.
      const crumbles = 0.024 * Math.sin(x * 13 + f) * Math.sin(z * 11 + 2) + 0.012 * Math.sin(x * 29 + z * 17);
      let d = 9;
      for (const [cx, cz, rx, rz] of PRESSED[foot]) d = Math.min(d, (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz));
      d += crumbles;
      const deep = 1 - THREE.MathUtils.smoothstep(d, foot === 'boot' ? -0.2 : -0.11, 0.05), rim = Math.exp(-(((d - 0.17) / 0.12) ** 2)) * (0.75 - 0.25 * Math.sign(z) * Math.min(1, Math.abs(z)));
      hollow[o] = deep;
      high[o] = rim * 0.45 - deep;
      changed[o] = Math.max(deep, Math.min(1, rim * 1.15)) * (1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), REACH * 0.86, REACH * 0.97));
    }
  });
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, at = (x: number, z: number) => high[Math.min(SIDE - 1, Math.max(0, j + z)) * w + Math.min(w - 1, Math.max(0, i + x))], k = SIDE / REACH / 4 / 6;
    px[o * 4] = THREE.MathUtils.clamp(0.5 - (at(1, 0) - at(-1, 0)) * k / 2, 0, 1) * 255;
    px[o * 4 + 1] = THREE.MathUtils.clamp(0.5 - (at(0, 1) - at(0, -1)) * k / 2, 0, 1) * 255;
    px[o * 4 + 2] = hollow[o] * 255; px[o * 4 + 3] = changed[o] * 255;
  }
  const t = new THREE.DataTexture(px, w, SIDE, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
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
  const print = texture(paint(), varying(vec2(p.x.mul(0.5).add(0.5).add(of.y).div(FEET.length), p.y.mul(0.5).add(0.5)))) as unknown as Vec4;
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
