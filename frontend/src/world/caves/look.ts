// look.ts: how the land's materials wear a cave's light (world/caves/light.ts packLight), for both of them: the node material reads the
// numbers, the classic one the GLSL.
import { GLOW_MOST } from './light.ts';
import type { Triple } from '../../types/place.ts';

/** What the eye still makes out where no light comes, times the rock's own colour. */
export const CAVE_DARK: Triple = [0.062, 0.08, 0.112];
/** How strong a glow of 1 lights the rock. */
export const CAVE_GLOW = 2.4;
/** The sun itself is let in where the sky's light is between these. */
export const CAVE_SUN = [0.45, 0.95] as const;

/** The classic renderer has no tone curve that keeps dark colours: they are given to it lighter. */
const CLASSIC_LIFT = '2.6';
const v3 = ([r, g, b]: Triple) => `vec3(${r}, ${g}, ${b})`;
/** The classic material's part: its varying, how the vertex unpacks it, and what the light is multiplied by and given. */
export const CAVE_GLSL = {
  decl: 'varying vec4 vCave;',
  /** What the eye's own place took from every light of the sky's (eyeLight.ts), given back. */
  taken: 'uniform float uTaken;',
  vertex: `
            float caveBits = floor(aAO / 4.0), caveHue = floor(color.g / 32.0), caveRed = mod(caveHue, 128.0) / 127.0, caveGreen = floor(caveHue / 128.0) / 127.0;
            float caveRoot = floor(caveBits / 64.0) / 255.0;
            vCave = vec4(vec3(caveRed, caveGreen, max(0.0, 1.0 - caveRed - caveGreen)) * caveRoot * caveRoot * ${GLOW_MOST.toFixed(1)}, 1.0 - mod(caveBits, 64.0) / 63.0);
            vAO = aAO - caveBits * 4.0;
            vBiome = mod(color.g, 32.0);`,
  // The lamps in a cave shine among the direct lights here, so for an eye outside the sun is thinned and not put out, and for one inside it is thin already.
  lights: `
        reflectedLight.indirectDiffuse *= vCave.a * uTaken;
        reflectedLight.indirectSpecular *= vCave.a * uTaken;
        reflectedLight.directDiffuse *= mix(mix(0.95, 0.2, 1.0 / uTaken), 1.0, smoothstep(${CAVE_SUN[0]}, ${CAVE_SUN[1]}, vCave.a));
        reflectedLight.directSpecular *= smoothstep(${CAVE_SUN[0]}, ${CAVE_SUN[1]}, vCave.a);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * (vCave.rgb * ${CAVE_GLOW.toFixed(1)} + ${v3(CAVE_DARK)} * ${CLASSIC_LIFT} * (1.0 - vCave.a));`,
};
