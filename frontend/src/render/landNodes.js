import { MeshStandardNodeMaterial } from 'three/webgpu';
import { vec3, vec4, float, dot, mix, clamp, select, smoothstep, positionView } from 'three/tsl';
import { LAND_DESAT_DUSK, LAND_DESAT_OBSIDIAN, LAND_DESAT_MAX, LAND_COOL_GREY, LAND_LUMA } from './landGrade.js';
import { AERIAL_NEAR, AERIAL_FAR, AERIAL_DESAT, AERIAL_HAZE, AERIAL_HORIZON, AERIAL_HORIZON_HAZE } from './aerialPerspective.js';
import { cloudShadowNode } from './cloudFieldNode.js';

/** How much of the sun's light the heart of a cloud takes from the ground under it. The sky's own light is untouched. */
const CLOUD_SHADOW_STRENGTH = 0.6;

// The land's shared shading terms as TSL, for the node materials WebGPURenderer draws under `?renderer=webgpu`
// (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). Each is the node twin of the GLSL its own module
// generates, built from that module's constants, so the two renderers grade, haze and shade the land by one set of
// numbers. This module imports three's TSL, so only the WebGPU path may import it: the boot bundle must not hold it
// (scripts/ci/bundle-budget.mjs).

const LUMA = vec3(...LAND_LUMA);

/** render/landGrade.js landGradeGlsl: the danger-mood grade of an albedo `rgb` (vec3) at `mood` (float, 0..2). */
export function landGradeNode(rgb, mood) {
  const danger = clamp(mood, 0, 2);
  const lum = dot(rgb, LUMA);
  const desat = select(danger.lessThanEqual(1), danger.mul(LAND_DESAT_DUSK), danger.sub(1).mul(LAND_DESAT_OBSIDIAN).add(LAND_DESAT_DUSK));
  const coolGrey = vec3(...LAND_COOL_GREY.map((k) => lum.mul(k)));
  return mix(rgb, coolGrey, clamp(desat, 0, LAND_DESAT_MAX));
}

/** render/aerialPerspective.js aerialGlsl: `rgb` (the lit colour) hazed toward `skyHorizon` by `viewDistance` metres. */
export function aerialNode(rgb, viewDistance, skyHorizon) {
  const aerial = smoothstep(AERIAL_NEAR, AERIAL_FAR, viewDistance);
  const lum = dot(rgb, LUMA);
  const desat = mix(rgb, vec3(lum), aerial.mul(AERIAL_DESAT));
  const deep = smoothstep(AERIAL_FAR, AERIAL_HORIZON, viewDistance);
  return mix(desat, skyHorizon, aerial.mul(AERIAL_HAZE).add(deep.mul(AERIAL_HORIZON_HAZE - AERIAL_HAZE)));
}

/**
 * A lit standard node material whose lit colour is hazed toward `hazeColor` (a vec3 uniform) by view distance, before
 * fog, where the GLSL patches put aerialGlsl (after opaque_fragment). three applies a material's outputNode after the
 * fog, so the haze goes in setupOutput instead.
 */
export class HazedStandardNodeMaterial extends MeshStandardNodeMaterial {
  constructor(params, hazeColor) {
    super(params);
    this.hazeColor = hazeColor;
  }

  setupOutput(builder, outputNode) {
    const hazed = aerialNode(outputNode.rgb, positionView.length(), this.hazeColor);
    return super.setupOutput(builder, vec4(hazed, outputNode.a));
  }
}

/**
 * The factor the sun's direct light takes at `worldPos` under the clouds the sky draws (render/cloudFieldNode.js): 1 in
 * clear air, under no cover, and with the sun down. `time` is not read: the clouds' own drift moves the shadow.
 */
export function cloudShadeNode(worldPos, sunDir, time, cover, strength = CLOUD_SHADOW_STRENGTH) {
  return mix(float(1), cloudShadowNode(worldPos, sunDir, float(strength)), cover);
}
