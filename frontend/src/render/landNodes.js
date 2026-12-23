import { MeshStandardNodeMaterial } from 'three/webgpu';
import { vec2, vec3, vec4, float, dot, sin, fract, floor, mix, max, clamp, select, smoothstep, normalize, positionView } from 'three/tsl';
import { LAND_DESAT_DUSK, LAND_DESAT_OBSIDIAN, LAND_DESAT_MAX, LAND_COOL_GREY, LAND_LUMA } from './landGrade.js';
import { AERIAL_NEAR, AERIAL_FAR, AERIAL_DESAT, AERIAL_HAZE, AERIAL_HORIZON, AERIAL_HORIZON_HAZE } from './aerialPerspective.js';
import { CLOUD_PARAMS, CLOUD_SHADOW_STRENGTH } from './cloudField.js';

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

const cfHash = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
export const cfNoiseNode = (p) => {
  const i = floor(p);
  const q = fract(p);
  const u = q.mul(q).mul(q.mul(-2).add(3));
  return mix(
    mix(cfHash(i), cfHash(i.add(vec2(1, 0))), u.x),
    mix(cfHash(i.add(vec2(0, 1))), cfHash(i.add(vec2(1, 1))), u.x),
    u.y,
  );
};

/** render/cloudField.js cloudGlsl's cloudNoise, cloudDensity and cloudPlane, in that order of use. */
export function cloudNoiseNode(p) {
  return cfNoiseNode(p).mul(0.65).add(cfNoiseNode(p.mul(2.3).add(vec2(17, 9))).mul(0.35));
}

export function cloudDensityNode(p, params = CLOUD_PARAMS) {
  return smoothstep(params.threshold - params.softness, params.threshold + params.softness, cloudNoiseNode(p));
}

export function cloudPlaneNode(origin, dir, time, params = CLOUD_PARAMS) {
  const k = float(params.height).sub(origin.y).div(max(dir.y, 0.05));
  const hit = origin.xz.add(dir.xz.mul(k)).add(vec2(params.wind[0], params.wind[1]).mul(time));
  return hit.mul(params.scale);
}

/**
 * render/cloudField.js cloudShadowGlsl's `cloudShade`: the factor the sun's direct light takes at `worldPos` under the
 * drifting cloud field. 1 under a clear sky, under no cover, and with the sun down.
 */
export function cloudShadeNode(worldPos, sunDir, time, cover, strength = CLOUD_SHADOW_STRENGTH) {
  const sun = normalize(sunDir);
  const density = cloudDensityNode(cloudPlaneNode(worldPos, sun, time));
  return float(1).sub(density.mul(strength).mul(cover).mul(smoothstep(0.05, 0.25, sun.y)));
}
