// The far sea at night. The near sea's albedo gives up NIGHT_DESAT of its chroma toward its own luminance as the sun
// sets (render/oceanLook.js nightOf); the far field draws water as a plain vertex colour, the ocean's own cyan, which
// would keep all its chroma and read as lit tropical water beside a grey-blue near sea. The far field takes the same
// night term on its water. Its water is every vertex at FAR_WATER_Y (world/farField.js farColumn), so the term is
// weighted by how close a fragment lies to that height: full on the water, gone a metre up the shore, and gone on the
// skirt that hangs far below it, which is land.
import { SEA_LEVEL } from './oceanProfile.ts';
import { FAR_WATER_SINK } from './farField.ts';
import { NIGHT_DESAT, NIGHT_SUN_Y } from '../render/oceanLook.js';

export const FAR_WATER_Y = SEA_LEVEL - FAR_WATER_SINK;
/** Metres from FAR_WATER_Y over which the night term fades out. */
export const FAR_WATER_BAND = 1;

const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/**
 * How far a far-field fragment at world height `y` is pulled toward its luminance, with the sun's y at `sunY`.
 * @internal the gates' oracle for the generated GLSL and the node term.
 */
export function farWaterNight(y: number, sunY: number) {
  const night = 1 - smooth(NIGHT_SUN_Y[1], NIGHT_SUN_Y[0], sunY); // nightOf, with the smoothstep's edges in order
  return night * NIGHT_DESAT * (1 - smooth(0, FAR_WATER_BAND, Math.abs(y - FAR_WATER_Y)));
}

/** farWaterNight as GLSL on the far material's `diffuseColor`, from `vWorldPos` and the `uSunDir` uniform. */
export function farWaterNightGlsl() {
  const f = (v: number) => v.toFixed(4);
  return `
        float farNight = 1.0 - smoothstep(${f(NIGHT_SUN_Y[1])}, ${f(NIGHT_SUN_Y[0])}, uSunDir.y);
        float farWater = 1.0 - smoothstep(0.0, ${f(FAR_WATER_BAND)}, abs(vWorldPos.y - ${f(FAR_WATER_Y)}));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), farNight * ${f(NIGHT_DESAT)} * farWater);
`;
}
