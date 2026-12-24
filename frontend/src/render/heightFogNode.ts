import {
  Fn, If, uniform, vec3, vec4, float, exp, max, min, mix, dot, pow, sin, smoothstep, output, positionWorld, cameraPosition,
} from 'three/tsl';
import type { Color, Vector3 } from 'three';
import type { Float, UniformOf, Vec3 } from '../types/nodes.ts';
import { airOf, makeAir, AIR_BETA, MIST_FLOOR, MIST_RISE } from './air.ts';
import { skyFrameRef, moodRef } from './mood.ts';
import { horizonAirNode } from './skyDomeNodeMaterial.ts';

// render/air.js drawn: the scene's fog under WebGPU, so every fogged material (land, trees, water, buildings) stands in
// the same air. Only the WebGPU path imports this module.

const air = makeAir();
const each = <V extends number | Color | Vector3,>(value: V, read: () => V) => uniform(value as never).onRenderUpdate(() => read() as never) as unknown as UniformOf<V>;
const u = {
  clear: each(1, () => { airOf(skyFrameRef.current, moodRef.current, air); return air.clear; }),
  // A boss's sky closes the arena in its own murk, which is not the dome's fire at the horizon.
  // Nor is a storm's: its deck of cloud stands before the dome, darker than the horizon would be.
  open: each(1, () => (1 - Math.min(1, Math.max(0, moodRef.current - 1))) * (1 - 0.85 * skyFrameRef.current.storm)),
  mist: each(0, () => air.mist),
  color: each(air.color, () => air.color),
  leeward: each(air.leeward, () => air.leeward),
  sunward: each(air.sunward, () => air.sunward),
  warmth: each(0, () => air.warmth),
  mistColor: each(air.mistColor, () => air.mistColor),
  sunDir: each(air.sunDir, () => air.sunDir),
};

/** The mist's optical depth from height `y0` to `y1` over `d` metres: its density falls off by e every MIST_RISE. */
export function mistDepthNode(density: Float, y0: Float, y1: Float, d: Float) {
  const a = exp(min(max(y0.sub(MIST_FLOOR).negate().div(MIST_RISE), -40), 0.7));
  const rise = max(y1.sub(y0).div(MIST_RISE), -8).add(0.0031); // never quite level: the sum below divides by it
  const k = float(1).sub(exp(rise.negate())).div(rise);
  return density.mul(a).mul(d).mul(max(k, 0));
}

/** How far from the eye the mist starts, and the air some way after it, metres. */
const MIST_FROM = 12;
/** `rgb` as it reaches the eye at `eye` from `point` through the hour's air. */
export const throughAirNode = Fn(([rgb, point, eye]: [Vec3, Vec3, Vec3]) => {
  const to = point.sub(eye).toVar();
  const d = to.length().toVar();
  // Up to where the mist starts all of this comes to nothing, and half of a meadow's points are nearer.
  const seen = rgb.toVar();
  If(d.greaterThan(MIST_FROM), () => {
    const dir = to.div(max(d, 0.001));
    // The first metres are clear, so what the player stands among keeps its own colour.
    const clear = max(d.sub(24), 0).div(u.clear);
    const through = exp(vec3(...AIR_BETA).mul(clear.negate()));
    const side = dot(dir, u.sunDir).toVar();
    const toward = max(side, 0);
    const glow = pow(toward, 7).mul(0.7).add(pow(toward, 2).mul(0.22)).mul(u.warmth);
    const near = mix(mix(u.color, u.leeward, smoothstep(-0.7, 0.35, side).oneMinus()), u.sunward, glow);
    // The farthest land is seen through nothing but air, so it ends as the very colour the dome has behind it: no edge.
    const lit = mix(near, horizonAirNode(dir), smoothstep(0.5, 2.6, clear).mul(u.open));
    // Colour goes before light does: a far wood is a blue-grey mass before it is sky.
    const plain = mix(rgb, vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.92, 0.99, 1.12)), float(1).sub(exp(clear.mul(-0.9))).mul(0.55));
    const hazed = plain.mul(through).add(lit.mul(vec3(1).sub(through)));
    // The mist lies in banks a few hundred metres across.
    const banks = sin(point.x.mul(0.013).add(sin(point.z.mul(0.009)).mul(1.7))).mul(sin(point.z.mul(0.011).add(sin(point.x.mul(0.007)).mul(1.9)))).mul(0.35).add(0.85);
    const veil = float(1).sub(exp(mistDepthNode(u.mist.mul(banks), eye.y, point.y, d.sub(MIST_FROM)).negate()));
    seen.assign(mix(hazed, mix(u.mistColor, u.sunward, glow.mul(0.8)), veil.mul(0.94)));
  });
  return seen;
});

/** The scene's fog node. The scene's own FogExp2 still turns fog on in each material; its colour and density are the
 *  WebGL renderer's. */
export function createHeightFogNode() {
  return vec4(throughAirNode(output.rgb, positionWorld, cameraPosition), output.a);
}
