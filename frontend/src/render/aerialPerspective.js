// aerialPerspective.js — the distance haze the land takes on (S2 aerial perspective): distant land desaturates
// and hazes toward the sky's horizon colour, so far hills read as atmospheric DEPTH rather than a dark wall.
//
// ONE definition, read by the terrain (world/terrainMaterial.js) and the far field beyond it (world/FarField.jsx).
// Moved out of Terrain.jsx when the far field arrived: two materials hazing the same hills by two copies of
// the arithmetic is a seam waiting to happen where the loaded terrain meets the far field.
//
// Goes after three's `opaque_fragment` (before fog). Needs `vViewPosition` (every lit three material has it)
// and a `uniform vec3 skyHorizon`, set per frame from the mood.

/**
 * Haze ramps in from AERIAL_NEAR to AERIAL_FAR metres from the camera. Sized for a world seen to 2.6 km: land keeps
 * about nine tenths of its own colour at 165 m, three fifths at 600 m and a third at 1.65 km (with the day's fog and the
 * height fog's thinning over the valleys), so a range a kilometre off still shows its biome and a landmark 1.65 km off
 * its shape. Ramped for the old 500 m world, half of every colour was gone by 165 m and the wild lands read as fog.
 */
export const AERIAL_NEAR = 40;
export const AERIAL_FAR = 400;
/** At full distance: how far toward grey, and how far toward the horizon colour. */
export const AERIAL_DESAT = 0.22;
export const AERIAL_HAZE = 0.40;
/**
 * The second stage (World W1): past AERIAL_FAR the haze keeps deepening, out to the horizon ring's edge, where land
 * stands AERIAL_HORIZON_HAZE of the way to the horizon colour. A range 2 km off reads paler and bluer than one 600 m
 * off, which is what makes distance legible (the far ranges of a Zelda vista). Nearer than AERIAL_FAR nothing changes.
 */
export const AERIAL_HORIZON = 2600;
export const AERIAL_HORIZON_HAZE = 0.68;

export function aerialGlsl() {
  return `
        float aerialD = length(vViewPosition);
        float aerial = smoothstep(${AERIAL_NEAR.toFixed(1)}, ${AERIAL_FAR.toFixed(1)}, aerialD);
        float aerialDeep = smoothstep(${AERIAL_FAR.toFixed(1)}, ${AERIAL_HORIZON.toFixed(1)}, aerialD);
        float alum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(alum), aerial * ${AERIAL_DESAT});
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skyHorizon, aerial * ${AERIAL_HAZE} + aerialDeep * ${(AERIAL_HORIZON_HAZE - AERIAL_HAZE).toFixed(2)});
`;
}
