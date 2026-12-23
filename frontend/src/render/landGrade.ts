// landGrade.js — the danger-mood grade the LAND takes on (spec §4): it cools and desaturates toward dusk and
// goes near-monochrome at obsidian (the boss sky). LUMINANCE-PRESERVING — no darkening — so dusk stays
// readable; the per-mood LIGHTING sets brightness. Gentle at dusk (mood <= 1), strong only at obsidian (1 -> 2).
//
// ONE definition, spliced by the terrain (world/terrainMaterial.js) and the far field beyond it (world/FarFieldView.tsx).
// Moved out of Terrain.jsx for QUEUE R3.7: the far horizon kept its full daytime colour in the boss fight while
// the land in front of it went grey — a seam exactly where the two meet, in the one scene that matters most.
//
// Goes right after three's `color_fragment` (the albedo), before lighting. Needs a `uniform float mood`, set per
// frame from the smoothed mood (render/mood.js moodRef).

/** Desaturation reached at dusk (mood 1), then added on the way to obsidian (mood 2), and its ceiling. */
export const LAND_DESAT_DUSK = 0.18;
export const LAND_DESAT_OBSIDIAN = 0.54;
export const LAND_DESAT_MAX = 0.75;
/** The cool grey the land desaturates toward: its luminance times these per channel, and the luminance weights. */
export const LAND_COOL_GREY: readonly [r: number, g: number, b: number] = [0.92, 0.96, 1.06];
export const LAND_LUMA: readonly [r: number, g: number, b: number] = [0.299, 0.587, 0.114];

export function landGradeGlsl() {
  return `
        float danger = clamp(mood, 0.0, 2.0);
        float moodLum = dot(diffuseColor.rgb, vec3(${LAND_LUMA.join(', ')}));
        float desat = danger <= 1.0 ? danger * ${LAND_DESAT_DUSK.toFixed(2)} : ${LAND_DESAT_DUSK.toFixed(2)} + (danger - 1.0) * ${LAND_DESAT_OBSIDIAN.toFixed(2)};
        vec3 coolGrey = vec3(${LAND_COOL_GREY.map((k) => `moodLum * ${k.toFixed(2)}`).join(', ')});
        diffuseColor.rgb = mix(diffuseColor.rgb, coolGrey, clamp(desat, 0.0, ${LAND_DESAT_MAX.toFixed(2)}));
`;
}
