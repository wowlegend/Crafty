// look.ts — the materials of the missions' halls, one a stuff.
import * as THREE from 'three';
import { mirroredSky, photograph, surfacesHere, type SurfaceKind } from '../../render/surface.ts';
import type { Stuff } from './mason.ts';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, dot, mx_noise_float, normalView, normalize, positionLocal, positionView, positionViewDirection, pow, mix, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { FULL } from './bake.ts';
import { hallNode } from './hallNode.ts';

/** The water that lights a hall: how high its face stands in the world, and how strongly it does. */
export interface Water { face: number; strength: number; dry: boolean; /** How much of a dark that isn't night lies in it, 0 to 1. */ dusk?: number; /** How much of the photographs' stains is washed off, 0 to 1. */ clean?: number }
interface Look { kind: SurfaceKind; tile: number; bump: number; rough: number; metal: number }
const LOOKS: Readonly<Record<Exclude<Stuff, 'green' | 'glass' | 'shaft'>, Look>> = {
  wall: { kind: 'rock', tile: 3.6, bump: 1, rough: 0.86, metal: 0 },
  carved: { kind: 'marble', tile: 2.8, bump: 0.7, rough: 0.6, metal: 0 },
  floor: { kind: 'marble', tile: 2.4, bump: 0.8, rough: 0.42, metal: 0 },
  bronze: { kind: 'metal', tile: 1.3, bump: 0.6, rough: 0.4, metal: 0.6 },
  glaze: { kind: 'marble', tile: 0.9, bump: 0.2, rough: 0.18, metal: 0 },
};
const looks = new WeakMap<Water, Record<Stuff, THREE.Material>>();
/** Every material of the halls that this water lights; `looksHere` says when their photographs have come. */
export function hallLooks(water: Water) {
  let l = looks.get(water);
  if (!l) looks.set(water, l = make(water));
  return l;
}
export const looksHere = () => surfacesHere([...new Set(Object.values(LOOKS).map((l) => l.kind))]);
function make(water: Water): Record<Stuff, THREE.Material> {
  const made = Object.fromEntries(Object.entries(LOOKS).map(([stuff, { kind, ...l }]) => [stuff, hallNode({ map: photograph(`${kind}.color`, true), relief: photograph(`${kind}.normal`, false), ...l }, water)]));
  // Metal mirrors the sky, as every other piece of it does.
  Object.assign(made.bronze, { envMap: mirroredSky.texture, envMapIntensity: 0.8 });
  const glass = new MeshBasicNodeMaterial();
  glass.colorNode = attribute<'vec3'>('tone', 'vec3').mul(FULL * 1.25).mul(mix(vec3(1), vec3(0.3, 0.2, 0.62), uniform(0).onRenderUpdate(() => water.dusk ?? 0)));
  const shaft = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const edge = pow(abs(dot(normalize(normalView), positionViewDirection)), 3), dust = mx_noise_float(positionLocal.mul(vec3(0.7, 0.25, 0.7)).add(vec3(0, time.mul(0.05), 0))).mul(0.35).add(0.75);
  shaft.colorNode = vec3(1, 0.93, 0.72).mul(attribute<'vec3'>('tone', 'vec3').mul(FULL)).mul(edge).mul(dust).mul(smoothstep(0.5, 5, positionView.z.negate())).mul(0.17);
  return { ...made, glass, shaft, green: hallNode({ map: photograph('marble.color', true), relief: photograph('marble.normal', false), tile: 3, bump: 0, rough: 0.7, metal: 0, thin: true }, water) } as unknown as Record<Stuff, THREE.Material>;
}
