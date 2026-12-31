// How the frame's light becomes the screen's. One curve for everything.
import * as THREE from 'three';
import { moodRef, skyFrameRef } from './mood.js';
import { Fn, clamp, smoothstep, uniform, vec3, float, max, mix, exp, dot, select, pow } from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's Fn arguments have no useful type */
type N = any;

const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** Below this a colour is shown exactly as it was lit: the shade keeps its light and the sky its painted colours. */
const SHOULDER = 0.6;
/** How fast light past the shoulder runs to white. */
const TO_WHITE = 0.06;
/** How far each channel bends on its own: fire runs from orange to yellow as it burns, as it does to the eye. */
const BURN = 0.7;

/**
 * Light to screen: as it is up to the shoulder, then bent over so that nothing clips, most of its hue kept and its colour let go a little as
 * it nears white. Picked by eye: AgX drew sky and grass as milk, ACES paled the sky and the leaves, and Khronos Neutral turned fire pink and
 * darkened every dark colour, which is most of what open shade holds.
 */
export const toneCurveNode: N = Fn(([color]: [N]) => {
  const c: N = max(color, 0).toVar();
  const peak = max(c.r, max(c.g, c.b)).toVar();
  const room = 1 - SHOULDER;
  const bent = select(peak.greaterThan(SHOULDER), float(1).sub(exp(peak.sub(SHOULDER).div(-room)).mul(room)), peak).toVar();
  const held = c.mul(bent.div(max(peak, 1e-5)));
  const hot = c.add(vec3(0, 0.09, 0.02).mul(max(c.r.sub(1), 0))).toVar();
  const own = select(hot.greaterThan(SHOULDER), vec3(1).sub(exp(hot.sub(SHOULDER).div(-room)).mul(room)), hot);
  const white = float(1).sub(float(1).div(peak.sub(bent).mul(TO_WHITE).add(1)));
  return mix(mix(held, own, BURN), vec3(bent), white);
});

/** What the grade turns about: a night's middle grey, and by day as bright as sunlit grass, so its contrast is spent on
 *  deeper shade and not on brighter light. */
const PIVOT_NIGHT = 0.18, PIVOT_DAY = 0.42, CONTRAST_DAY = 0.45, TOE = 0.06;

/** The moon's colour over its own light, and in w how far the night has the eye to itself: not at all until the sun has set,
 *  where a ninth of the daylight is left, for the key light has the sun's colour up to there and the moon's from there on. */
const moon: N = uniform(new THREE.Vector4(1, 1, 1, 0)).onRenderUpdate((_: unknown, self: N) => {
  const { keyColor: m, daylight } = skyFrameRef.current;
  const light = Math.max(0.2126 * m.r + 0.7152 * m.g + 0.0722 * m.b, 1e-3);
  return self.value.set(m.r / light, m.g / light, Math.min(m.b / light, 1.4), (1 - Math.min(1, daylight * 9)) * (1 - Math.min(1, Math.max(0, moodRef.current - 1))));
});
/** How much of the day's light there is: by day the script's contrast goes further. */
const daytime: N = uniform(1).onRenderUpdate((_: unknown, self: N) => { self.value = Math.min(1, skyFrameRef.current.daylight * 3); });
/** What a night makes of the land, each over its own light: the shade a deep blue and what the moon falls on silver; on a blood moon's night wine and rose. */
const byNight = (pale: readonly number[], red: readonly number[]): N => uniform(new THREE.Vector3()).onRenderUpdate((_: unknown, self: N) => {
  const k = skyFrameRef.current.blood;
  return self.value.set(...pale.map((v, i) => v + (red[i]! - v) * k));
});
const nightShade: N = byNight([0.42, 0.86, 2.3], [1.75, 0.72, 1.45]), nightLit: N = byNight([0.94, 1, 1.06], [1.9, 0.75, 0.62]);
/** Under this much light a night's shade goes a little deeper than it was lit; no further, since one fights in it. */
const NIGHT_KNEE = 0.3;
/** What a night leaves of green, no brighter or darker for it; a red moon's night nothing. */
const nightGreen: N = byNight([0.64, 1.1, 1.01], [1, 1, 1]);
/** And of gold. */
const NIGHT_GOLD = vec3(0.62, 0.42, 0.26);
/** By moonlight the eye loses colour, but not a flame's: greens and browns go most of the way to the moon's own silver,
 *  what is blue or violet hardly, and what burns not at all. A flame is redder than it is green (in `seen`, the light before the
 *  saturation): a leaf with the moon behind it has as little blue, and was let through as a burning green. */
const moonlit = (c: N, seen: N): N => {
  const warm = smoothstep(2, 3.2, c.r.div(max(c.b, 1e-4))).mul(smoothstep(1.1, 1.5, seen.r.div(max(seen.g, 1e-4)))), blue = smoothstep(1, 1.6, c.b.div(max(c.g, 1e-4)));
  const cold = moon.w.mul(float(1).sub(warm)).toVar(), light = dot(c, LUMA).toVar();
  // Silver where the moon falls and blue where it does not: greens left as they were made a night look like a day under frost.
  const lit = smoothstep(0.02, 0.34, light), silver = mix(nightShade, moon.xyz.mul(nightLit), lit).mul(light);
  const deep = pow(clamp(light.div(NIGHT_KNEE), 0.02, 1), 0.1).mul(0.97);
  // What is green keeps a breath of it: by the moon alone a meadow looked frosted.
  const green = smoothstep(1.25, 1.7, c.g.div(max(c.r, 1e-4))).mul(smoothstep(1.15, 0.8, c.b.div(max(c.g, 1e-4)))); // and no stone in blue shade
  // And an autumn tree its gold, dusky and no brighter than the green ones about it: without it a yellow crown was a heap of white paper.
  // Only where the moon falls: in the shade its leaves go blue with all the others, or a maple is half brown and half blue, like a soldier's coat.
  const rg = c.r.div(max(c.g, 1e-4)), gold = smoothstep(0.64, 0.94, rg).mul(smoothstep(1.45, 1.2, rg)).mul(smoothstep(1.05, 1.6, c.r.div(max(c.b, 1e-4)))).mul(smoothstep(0.015, 0.16, light));
  return mix(c, silver, cold.mul(mix(float(0.8), 0.62, lit)).mul(float(1).sub(blue.max(gold).mul(0.75)))).mul(mix(float(1), deep, cold.mul(float(1).sub(blue.mul(0.5))))).mul(mix(vec3(1), nightGreen, green.mul(cold))).mul(mix(vec3(1), NIGHT_GOLD, gold.mul(cold)));
};

/**
 * The finish, before the curve: `saturation` about the colour's own light; `contrast` mostly of the light alone, so a leaf
 * keeps its hue from deep shade to full sun; then cool shade and warm light, a few hundredths of each.
 */
export const gradeNode: N = Fn(([color, saturation, contrast]: [N, N, N]) => {
  const c: N = max(moonlit(mix(vec3(dot(color, LUMA)), color, float(saturation).add(1)), color), 0).toVar();
  const k: N = float(contrast).mul(mix(1, 2.5, daytime)).toVar(), day: N = clamp(k.div(CONTRAST_DAY), 0, 1);
  const pivot: N = mix(float(PIVOT_NIGHT), float(PIVOT_DAY), day.mul(day)).toVar();
  const light: N = max(dot(c, LUMA), 1e-5).toVar();
  // It lets go of the deepest shade, which is to stay a colour.
  const even = c.mul(pow(light.add(TOE).div(pivot.add(TOE)), k)), each = pow(c.div(pivot), vec3(k.add(1))).mul(pivot);
  const out: N = mix(each, even, 0.85).toVar();
  return out.mul(mix(vec3(1), mix(vec3(0.93, 0.99, 1.09), vec3(1.03, 1, 0.95), clamp(light.div(0.35), 0, 1)), day));
});
