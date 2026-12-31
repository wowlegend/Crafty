// wandererShade.ts: the shadow of the Wanderer (world/wanderer.ts) on whatever lies behind it from the sun, itself among it, as far as the eye sees: the sun's maps hold only what is
// near. Its body is one round shape; its limbs cast theirs in the maps, once one stands under it.
import * as THREE from 'three';
import { Fn, If, dot, cross, float, length, max, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { SIZE } from '../world/wanderer.ts';
import { skyFrameRef } from './mood.ts';

/** Its middle, and how much of a shadow it throws, none while it is not here; and the way it goes, on the ground plane. */
export const wandererAt = uniform(new THREE.Vector4(0, 0, 0, 0)), wandererHeads = uniform(new THREE.Vector2(0, 1));
/** Half as wide, as high and as long as it is, metres; and the share of the sun that it takes. */
const HALF = [22 * SIZE, 13 * SIZE, 27 * SIZE] as const, DARK = 0.88;
/** Nobody farther off than this is in its shadow. */
const REACH = 480;
const sunDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir));

/** The share of the sun's light that comes past it to the point drawn. */
export const wandererShadeNode = Fn(() => {
  const light = float(1).toVar(), to = wandererAt.xyz.sub(positionWorld).toVar();
  If(wandererAt.w.greaterThan(0).and(dot(to, to).lessThan(REACH * REACH)), () => {
    const its = (v: Vec3) => vec3(v.x.mul(wandererHeads.y).sub(v.z.mul(wandererHeads.x)), v.y, v.x.mul(wandererHeads.x).add(v.z.mul(wandererHeads.y))).div(vec3(...HALF)) as unknown as Vec3;
    const o = its(to as unknown as Vec3).toVar(), s = its(sunDir as unknown as Vec3).toVar(), long = max(length(s), 1e-4), off = length(cross(o, s)).div(long);
    const soft = smoothstep(0.15, 0.6, length(to).div(REACH)).mul(0.16).add(0.1);
    light.assign(float(1).sub(smoothstep(float(0.98).add(soft), float(0.98).sub(soft), off).mul(smoothstep(0.45, 1.1, dot(o, s).div(long))).mul(DARK).mul(wandererAt.w).mul(smoothstep(0.03, 0.14, sunDir.y))));
  });
  return light;
}) as unknown as () => Float;
