/**
 * The sun's shafts: GameScene's GodRays (pmndrs postprocessing, WebGL) and render/nodePostFx.jsx's twin (three's
 * WebGPURenderer) read the one set, so the two renderers cast the same light.
 */
export const SUN_SHAFTS = { density: 0.97, decay: 0.95, weight: 1.1, exposure: 0.88, clampMax: 1 } as const;

/**
 * How strongly the shafts blend, by the sun's height (the y of the unit sun direction). Shafts read as light when the
 * sun is low and shines across the land; high in the sky the same pass only washes the top of the frame pale, so the
 * blend falls from full at SHAFTS_FULL_BELOW to SHAFTS_HIGH at SHAFTS_HIGH_ABOVE (the arc's noon stands near 0.54).
 */
export const SHAFTS_FULL_BELOW = 0.2;
export const SHAFTS_HIGH_ABOVE = 0.48;
export const SHAFTS_HIGH = 0.35;

export function shaftStrength(sunY: number) {
  const t = Math.min(Math.max((sunY - SHAFTS_FULL_BELOW) / (SHAFTS_HIGH_ABOVE - SHAFTS_FULL_BELOW), 0), 1);
  const s = t * t * (3 - 2 * t);
  return 1 - (1 - SHAFTS_HIGH) * s;
}
