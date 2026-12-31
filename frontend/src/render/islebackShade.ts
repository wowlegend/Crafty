// The shadow of the Isleback (world/isleback.ts), which every lit thing takes with the sun's own light (render/Atmosphere.tsx), as far as
// the eye sees and at every quality: worked out from the beast's outline, since it swims far over what the shadow maps hold.
import * as THREE from 'three';
import { Fn, If, abs, dot, float, max, min, positionWorld, pow, smoothstep, uniform, vec2 } from 'three/tsl';
import type { Float } from '../types/nodes.ts';
import { skyFrameRef } from './mood.ts';

/** Where its middle is, and how much of its shadow there is (0 while it is not here). */
export const islebackAt = uniform(new THREE.Vector4(0, 0, 0, 0));
/** How much of its shadow it is let have: none for whoever stands on an island close under it (missions/lanterns/), where it would be dark for minutes. */
export const islebackDark = { share: 1 };
/** Which way it swims, on the ground plane. */
export const islebackHeads = uniform(new THREE.Vector2(0, -1));
/** Metres from its middle to the farthest it reaches, and the share of the sun it takes. */
const REACH = 108, DARK = 0.9;

const sunDir = uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir));

/** The share of the sun's light that comes past it to the point drawn, 1 where it is not in the way. */
export const islebackShadeNode = Fn(() => {
  const p = positionWorld, light = float(1).toVar(), up = max(sunDir.y, 0.05);
  const off = p.xz.add(sunDir.xz.mul(islebackAt.y.sub(p.y).div(up))).sub(islebackAt.xz).toVar();
  If(islebackAt.w.greaterThan(0).and(dot(off, off).lessThan(REACH * REACH)), () => {
    const along = dot(off, islebackHeads).negate().toVar(), across = abs(dot(off, vec2(islebackHeads.y.negate(), islebackHeads.x))).toVar();
    const body = smoothstep(1.2, 0.85, across.div(17).pow(2).add(along.sub(2).div(66).pow(2)));
    const r = min(across.div(76), 1), lead = float(-34).add(r.pow(1.75).mul(55)), wing = smoothstep(lead.sub(3), lead.add(4), along).mul(smoothstep(20, 12, along)).mul(smoothstep(78, 70, across));
    const tail = smoothstep(27, 21, across).mul(smoothstep(-3, 3, along.sub(58).sub(pow(across.div(25), 1.5).mul(16)))).mul(smoothstep(79, 73, along));
    light.assign(float(1).sub(max(max(body, wing), tail).mul(DARK).mul(islebackAt.w).mul(smoothstep(0.05, 0.2, sunDir.y))));
  });
  return light;
}) as unknown as () => Float;
