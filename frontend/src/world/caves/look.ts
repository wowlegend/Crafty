// look.ts: how the land's materials wear a cave's light (world/caves/light.ts packLight), for both of them: the node material reads the
// numbers, the classic one the GLSL.
import type { Triple } from '../../types/place.ts';

/** What the eye still makes out where no light comes, times the rock's own colour. */
export const CAVE_DARK: Triple = [0.05, 0.066, 0.095];
/** How strong a glow of 1 lights the rock. */
export const CAVE_GLOW = 2.4;
/** The sun itself is let in where the sky's light is between these. */
export const CAVE_SUN = [0.45, 0.95] as const;

const v3 = ([r, g, b]: Triple) => `vec3(${r}, ${g}, ${b})`;
/** The classic material's part: its varying, how the vertex unpacks it, and what the light is multiplied by and given. */
export const CAVE_GLSL = {
  decl: 'varying vec4 vCave;',
  vertex: `
            float caveBits = floor(aAO / 4.0);
            float caveHues = floor(caveBits / 64.0);
            vec3 caveGlow = vec3(mod(caveHues, 16.0), mod(floor(caveHues / 16.0), 16.0), floor(caveHues / 256.0)) / 15.0;
            vCave = vec4(caveGlow * caveGlow, 1.0 - mod(caveBits, 64.0) / 63.0);
            vAO = aAO - caveBits * 4.0;`,
  // The lamps in a cave shine among the direct lights here, so the sun is thinned and not put out.
  lights: `
        reflectedLight.indirectDiffuse *= vCave.a;
        reflectedLight.indirectSpecular *= vCave.a;
        reflectedLight.directDiffuse *= mix(0.25, 1.0, smoothstep(${CAVE_SUN[0]}, ${CAVE_SUN[1]}, vCave.a));
        reflectedLight.directSpecular *= smoothstep(${CAVE_SUN[0]}, ${CAVE_SUN[1]}, vCave.a);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * (vCave.rgb * ${CAVE_GLOW.toFixed(1)} + ${v3(CAVE_DARK)} * (1.0 - vCave.a));`,
};
