/** The sun's shafts, as render/nodePostFx.tsx casts them. */
export const SUN_SHAFTS = { density: 0.97, decay: 0.95, weight: 1.1, exposure: 0.88, clampMax: 1 } as const;

/**
 * How strongly the shafts blend, by the sun's height (the y of the unit sun direction): from nothing at SHAFTS_FROM, as the disc clears the
 * land, to full at SHAFTS_FULL_ABOVE. Shafts read as light when the sun is low; high in the sky they only wash the top of the frame pale, so
 * the blend falls from SHAFTS_FULL_BELOW to SHAFTS_HIGH at SHAFTS_HIGH_ABOVE (noon stands near 0.54).
 */
const SHAFTS_FROM = 0.02;
const SHAFTS_FULL_ABOVE = 0.05;
export const SHAFTS_FULL_BELOW = 0.2;
export const SHAFTS_HIGH_ABOVE = 0.48;
export const SHAFTS_HIGH = 0.18;

const rise = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export function shaftStrength(sunY: number) {
  return rise(SHAFTS_FROM, SHAFTS_FULL_ABOVE, sunY) * (1 - (1 - SHAFTS_HIGH) * rise(SHAFTS_FULL_BELOW, SHAFTS_HIGH_ABOVE, sunY));
}
