import {
  Fn, If, uniform, vec3, vec4, float, exp, max, min, mix, dot, pow, sin, smoothstep, output, positionWorld, cameraPosition,
} from 'three/tsl';
import type { Color, Vector3 } from 'three';
import type { Float, UniformOf, Vec3 } from '../types/nodes.ts';
import { airOf, makeAir, AIR_BETA, CLEAR, HAZE_RISE, MIST_FLOOR, MIST_RISE } from './air.ts';
import { skyFrameRef, moodRef } from './mood.ts';
import { cloudLive } from './cloudShape.ts';
import { skyWeather } from './skyWeather.ts';
import { countryNow } from './countryAir.ts';
import { horizonAirNode, throughGap } from './skyDomeNodeMaterial.ts';
import { skyShareNode } from './skyLightNode.ts';
import { skyInDark, throughDark } from './theDark.ts';

// render/air.ts drawn: the scene's fog, so every fogged material (land, trees, water, buildings) stands in
// the same air.

const air = makeAir();
const each = <V extends number | Color | Vector3,>(value: V, read: () => V) => uniform(value as never).onRenderUpdate(() => read() as never) as unknown as UniformOf<V>;
const u = {
  clear: each(1, () => { airOf(skyFrameRef.current, moodRef.current, air); return air.clear; }),
  // A boss's sky closes the arena in its own murk, which is not the dome's fire at the horizon.
  // Nor is a storm's: its deck of cloud stands before the dome, darker than the horizon would be, and the light at its end is beyond the land.
  open: each(1, () => (1 - Math.min(1, Math.max(0, moodRef.current - 1))) * (1 - 0.85 * skyFrameRef.current.storm) * (1 - cloudLive.gap)),
  /** The share of what shuts the view that is the clear air's own haze: a rain, a fog or a dust storm stands as high as one can climb. */
  low: each(1, () => air.low),
  /** What a weather or a boss's sky takes of the view, a metre. */
  shut: each(0, () => air.shut),
  /** And what a wet country's breath takes. */
  breath: each(0, () => air.breath),
  mist: each(0, () => air.mist),
  floor: each(MIST_FLOOR, () => air.floor),
  color: each(air.color, () => air.color),
  leeward: each(air.leeward, () => air.leeward),
  sunward: each(air.sunward, () => air.sunward),
  lid: each(0, () => Math.min(1, skyWeather.deck * 1.1) * skyFrameRef.current.storm * (1 - skyWeather.dust * 0.6)),
  warmth: each(0, () => air.warmth),
  mistColor: each(air.mistColor, () => air.mistColor),
  sunDir: each(air.sunDir, () => air.sunDir),
  /** How much of its mushrooms' light hangs in a swamp's mist: by night alone, and not in the rain. */
  spores: each(0, () => countryNow.wisps * Math.max(0, 1 - skyFrameRef.current.daylight * 2.5) * (1 - skyWeather.deck) * (1 - Math.min(1, moodRef.current))),
};

const FAIR = CLEAR[3];

/** The mist's optical depth from height `y0` to `y1` over `d` metres: its density falls off by e every MIST_RISE. */
export function mistDepthNode(density: Float, y0: Float, y1: Float, d: Float, ground: Float = float(MIST_FLOOR)) {
  const a = exp(min(max(y0.sub(ground).negate().div(MIST_RISE), -40), 0.7));
  const rise = max(y1.sub(y0).div(MIST_RISE), -8).add(0.0031); // never quite level: the sum below divides by it
  const k = float(1).sub(exp(rise.negate())).div(rise);
  return density.mul(a).mul(d).mul(max(k, 0));
}

/** How thick the clear air is between two heights, as a share of what lies over the low land. */
const thinned = (y0: Float, y1: Float) => {
  const a = max(y0.sub(MIST_FLOOR), 0).div(HAZE_RISE).toVar(), b = max(y1.sub(MIST_FLOOR), 0).div(HAZE_RISE).toVar();
  const rise = b.sub(a).add(0.0031);
  return exp(a.negate()).mul(float(1).sub(exp(rise.negate())).div(rise));
};
/** How far from the eye the mist starts, and the air some way after it, metres. */
const MIST_FROM = 12;
/** How far a wet country's breath goes on being as thick as it is here, metres. */
const WOOD_M = 380;
/** How much air lies between `eye` and `point`, `d` metres apart: the haze as a share of what hides all but a third, and the mist's depth. Both are
 *  daylight on wet air: where little of the sky comes, in a cave, there is as little of them, and what is seen past its mouth has all of it. */
export function airBetween(point: Vec3, eye: Vec3, d: Float) {
  const lies = skyShareNode(point).toVar();
  // The mist lies in banks a few hundred metres across.
  const banks = sin(point.x.mul(0.013).add(sin(point.z.mul(0.009)).mul(1.7))).mul(sin(point.z.mul(0.011).add(sin(point.x.mul(0.007)).mul(1.9)))).mul(0.35).add(0.85);
  // The first metres are clear, so what the player stands among keeps its own colour.
  const way = max(d.sub(24), 0).toVar(), dry = float(1).div(u.clear).sub(u.breath).toVar();
  // A wood's breath is thickest round whoever stands in it. All the way to the horizon it made a white wall of every ridge past the third.
  const damp = float(1).sub(exp(way.div(-WOOD_M))).mul(u.breath).mul(WOOD_M);
  return { haze: way.mul(dry).mul(mix(float(1), thinned(eye.y, point.y), u.low.div(u.clear.mul(dry)))).add(damp).mul(lies), mist: mistDepthNode(u.mist.mul(banks).mul(lies), eye.y, point.y, d.sub(MIST_FROM), u.floor) };
}
/** The colour of the air itself along `dir`: the sky's own away from the sun, and its glow toward it. And that glow. */
const airAlong = (dir: Vec3) => {
  const side = dot(dir, u.sunDir).toVar(), toward = max(side, 0);
  const glow = pow(toward, 7).mul(0.7).add(pow(toward, 2).mul(0.22)).mul(u.warmth).toVar();
  return { glow, air: mix(mix(u.color, u.leeward, smoothstep(-0.7, 0.35, side).oneMinus()), u.sunward, glow) };
};
/** `rgb` as it reaches the eye at `eye` from `point` through the hour's air. */
export const throughAirNode = Fn(([rgb, point, eye]: [Vec3, Vec3, Vec3]) => {
  const to = point.sub(eye).toVar();
  const d = to.length().toVar();
  // Up to where the mist starts all of this comes to nothing, and half of a meadow's points are nearer.
  const seen = rgb.toVar();
  If(d.greaterThan(MIST_FROM), () => {
    const dir = to.div(max(d, 0.001));
    const { haze, mist } = airBetween(point, eye, d);
    // Past where a fair day has taken most of a far wood's own colour it takes the rest slowly, so the last of the land is still land, and no white line
    // stands between it and the mountains. A storm shuts it out as before.
    const way = haze.toVar(), clear = way.sub(max(way.sub(0.9), 0).mul(0.78).mul(u.open));
    const through = exp(vec3(...AIR_BETA).mul(clear.negate()));
    const { glow, air: near } = airAlong(dir);
    // The farthest land is seen through nothing but air, so it ends as the very colour the dome has behind it: no edge.
    // Under a deck of cloud the sky overhead is darker than the air along the land: a hill that hangs there, lost in the horizon's colour, was a pale hole in it.
    const lit = mix(near, horizonAirNode(dir), smoothstep(0.5, 2.6, clear).mul(u.open)).mul(mix(vec3(1), vec3(0.28, 0.32, 0.39), u.lid.mul(smoothstep(0.1, 0.42, dir.y))));
    // Colour goes before light does: a far wood is a blue-grey mass before it is sky.
    const plain = mix(rgb, vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.92, 0.99, 1.12)), float(1).sub(exp(clear.mul(-0.9))).mul(0.55));
    const hazed = plain.mul(through).add(lit.mul(vec3(1).sub(through)));
    const veil = float(1).sub(exp(mist.negate()));
    const lying = vec3(mix(u.mistColor, u.sunward, glow.mul(0.8))).toVar();
    // A swamp's mist by night has pools of light in it, sea-blue and violet, where its mushrooms stand close.
    If(u.spores.greaterThan(0.01), () => {
      const a = sin(point.x.mul(0.041).add(sin(point.z.mul(0.029)).mul(2.1))), b = sin(point.z.mul(0.037).add(sin(point.x.mul(0.023)).mul(2.3)));
      const pool = smoothstep(-0.25, 1, a.mul(b)).mul(exp(max(point.y.sub(u.floor).sub(4), 0).div(-7))).mul(u.spores);
      lying.addAssign(mix(vec3(0.02, 0.26, 0.32), vec3(0.2, 0.08, 0.4), smoothstep(-0.3, 0.6, a)).mul(pool));
    });
    seen.assign(mix(hazed, lying, veil.mul(0.94)));
  });
  return throughDark(seen, eye, to.div(max(d, 0.001)), d);
});

/** `rgb` gone into the sky's own rim by `k`, where a fair hour leaves one to go into. */
export const intoRim = (rgb: Vec3, dir: Vec3, k: Float) => mix(rgb, horizonAirNode(dir), k.mul(u.open)) as unknown as Vec3;

/** How far a wet country's breath reaches round the eye, metres; a swamp's lies no higher for being thicker. */
const BREATH_M = 90;
/** What stands kilometres off, past the farthest land, by the same air. `clean` is what a fair noon lets through of it, and
 *  `low` how deep it stands in the haze that lies along the ground, 0..1. Its alpha is how much of it there is to see:
 *  behind a storm, a fog or a boss's sky it is gone. */
export const fromAfarNode = Fn(([rgb, dir, clean, low]: [Vec3, Vec3, Float, Float]) => {
  // Where a storm ends they stand beyond it, dark before the light.
  const gap = throughGap(dir).toVar();
  // A wood's own breath hangs round whoever stands in it, and at the mountain's foot. The peak stands out of it, and does not turn to glass.
  const thick = pow(float(FAIR).mul(float(1).div(u.clear).sub(u.breath)), 1.5).mul(gap.mul(0.72).oneMinus()).toVar();
  // A fair dawn or night veils it by half as much as it does the land, or the great mountain is gone at the hour a new world opens in.
  const veiled = thick.sub(max(thick.sub(1), 0).mul(0.55).mul(u.open));
  const through = pow(vec3(clean), vec3(...AIR_BETA).mul(veiled.add(0.7).add(low.mul(3)))).mul(exp(vec3(...AIR_BETA).mul(min(u.breath, 0.007).mul(low.mul(2200).add(BREATH_M)).negate()))).toVar();
  const air = mix(airAlong(dir).air, horizonAirNode(dir), low.mul(0.75).add(0.25).mul(u.open)).mul(mix(vec3(1), vec3(0.42, 0.5, 0.62), gap.mul(low.mul(0.6).oneMinus())));
  // A rain takes all of it away: its air is paler than a storm's clouds behind it, and it would stand there cut out of paper. The haze of an hour or of a
  // wet wood only fills it, or the clouds and the stars shine through it.
  const shut = pow(u.shut.mul(FAIR), 1.5).mul(gap.mul(0.72).oneMinus()).toVar();
  const seen = rgb.mul(through).add(air.mul(vec3(1).sub(through))) as unknown as Vec3;
  return vec4(skyInDark(seen, dir), smoothstep(0.004, 0.05, pow(clean, max(shut, 1))).mul(smoothstep(3, 9, shut).oneMinus()));
});

/** The scene's fog node. The scene's own FogExp2 turns fog on in each material; this is what it draws. */
export function createHeightFogNode() {
  return vec4(throughAirNode(output.rgb, positionWorld, cameraPosition), output.a);
}
