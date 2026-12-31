import { vec3, float, dot, mix, clamp, select } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { cloudShadowNode } from './cloudFieldNode.ts';

// What the land, and what grows and stands on it, is shaded by alike: the danger mood's grade and the clouds' shadow.

/** How much of the SUN's light a full cloud removes from the ground under it (0..1). Ambient is untouched. */
const CLOUD_SHADOW_STRENGTH = 0.6;

/** Desaturation reached at dusk (mood 1), then added on the way to obsidian (mood 2), and its ceiling. */
const LAND_DESAT_DUSK = 0.18;
const LAND_DESAT_OBSIDIAN = 0.54;
const LAND_DESAT_MAX = 0.75;
/** The cool grey the land desaturates toward: its luminance times these per channel, and the luminance weights. */
const LAND_COOL_GREY: readonly [r: number, g: number, b: number] = [0.92, 0.96, 1.06];
const LAND_LUMA: readonly [r: number, g: number, b: number] = [0.299, 0.587, 0.114];

const LUMA = vec3(...LAND_LUMA);

/** The danger-mood grade of an albedo `rgb` (vec3) at `mood` (float, 0..2): the land cools and loses colour toward dusk and is nearly without any at
 *  the boss's sky. It keeps its lightness, so dusk stays readable: the hour's light sets that. */
export function landGradeNode(rgb: Vec3, mood: Float) {
  const danger = clamp(mood, 0, 2);
  const lum = dot(rgb, LUMA);
  const desat = select(danger.lessThanEqual(1), danger.mul(LAND_DESAT_DUSK), danger.sub(1).mul(LAND_DESAT_OBSIDIAN).add(LAND_DESAT_DUSK));
  const coolGrey = vec3(...LAND_COOL_GREY.map((k) => lum.mul(k)) as [Float, Float, Float]);
  return mix(rgb, coolGrey, clamp(desat, 0, LAND_DESAT_MAX));
}

/**
 * The factor the sun's direct light takes at `worldPos` under the clouds the sky draws (render/cloudFieldNode.ts): 1 in
 * clear air and with the sun down.
 */
export const cloudShadeNode = (worldPos: Vec3, sunDir: Vec3) => cloudShadowNode(worldPos, sunDir, float(CLOUD_SHADOW_STRENGTH));
