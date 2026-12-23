// oceanLook.ts — the ocean surface's shading terms, as a pure patch of three's standard fragment shader so a node
// test can run it on the real chunk order.
//
//   foam      written into `diffuseColor` before lighting, so the light rig lights it: white by day, moonlit grey at
//             night. Foam mixed in after lighting reads full white at every hour, a glow on a midnight sea.
//   Fresnel   toward the sky frame's horizon colour, so a grazing view reflects the sky of the hour, not a fixed teal.
//   glint     the key light's mirror image off the wave normal: the sun by day, the moon at night (the frame's key).
//   The Fresnel and the glint are added after `<opaque_fragment>` and before `<fog_fragment>`, so the fog covers
//   them like everything else; foam suppresses both, since foam is matte.
//   ripples   the small waves the sheet is too coarse for bend the light from a picture (render/seaPicture.ts): the sun's
//             road breaks into sparkles, and each ripple takes its own piece of the sky.
//   depth     world/seaDepth.ts says how deep the water is: pale and clear over the sand, surf along the shore, and
//             nothing seen through it where it is deep, so the edge of the loaded seabed never shows.
import * as THREE from 'three';
import { seaPicture } from './seaPicture.ts';
import { depthPicture, SPAN_M, RANGE_M, SHOAL_M } from '../world/seaDepth.ts';
import type { SkyFrame } from './mood.ts';

/** The water's MeshStandardMaterial surface (sRGB hexes), read by render/Ocean.jsx and by the colour model the ocean
 *  gates measure foam against. */
export const OCEAN_SURFACE = {
  color: '#10BCC6', roughness: 0.22, metalness: 0, emissive: '#0E7E93', emissiveIntensity: 0.22,
} as const;

/** The foam's albedo (sRGB): near-white, so the light rig alone sets how bright it reads. */
export const FOAM_HEX = '#F2FAFB';
/** How far a full crest moves the water's albedo toward the foam's. */
export const FOAM_WEIGHT = 0.85;
/** Schlick-shaped sky reflection: weight at full grazing, and its falloff power. A surface-skimming camera sees most
 *  of the sheet near grazing, so a heavier weight washes the whole sea toward the sky colour. */
export const FRESNEL_WEIGHT = 0.2;
export const FRESNEL_POWER = 3;
/** The glint: smoothstep edges on dot(reflected view, key direction). */
export const GLINT_LOBE = [0.9, 0.99] as const;
/** The glint's colour per unit of key light (keyColor x keyIntensity). At the noon key this matches the luminance the
 *  fixed highlight band had, and it stays under the bloom threshold on lit water, which no glint is cleared to cross. */
export const GLINT_GAIN = 0.069;
/** Water over sand (sRGB), and what a wave's crest lets through. */
export const SHALLOW_HEX = '#5FEBD2';
/** The picture's scale on the water, tiles to the metre, and how each of its two layers drifts, tiles to the second. */
export const RIPPLES = { a: 0.062, b: 0.147, driftA: [0.016, 0.009], driftB: [-0.021, 0.026], bend: 0.42 } as const;
/** Metres of water: pale until the second, and seen through until `clear`. */
export const SHALLOWS = { from: 0.4, to: 8, clear: 4 } as const;
/** Past this many metres from the eye nothing shows through deep water, and shallow. */
export const SEEN_THROUGH = { deep: [8, 36], shallow: [30, 110] } as const;
/** The night sea. A cyan albedo under the blue night sky keeps all its chroma while the land beside it loses half of
 *  its own (the light gates' model and the real-GPU midnight frames agree), so a calm midnight sea read as lit tropical
 *  water. By night the water's albedo gives up NIGHT_DESAT of its chroma toward its own luminance and its emissive
 *  NIGHT_EMISSIVE_DIM of its glow, both weighted by `nightOf`, so the sea fades as the land does. */
export const NIGHT_DESAT = 0.8;
export const NIGHT_EMISSIVE_DIM = 0.85;
/** Sun heights (the frame's sunDir y) between which the night term rises from 0 to 1: from just above the horizon,
 *  where the land's colour starts to fall, to the depth at which the land has lost its chroma. */
export const NIGHT_SUN_Y = [0.05, -0.2] as const;

/** How much of the night term a sky frame takes: 0 by day, 1 once the sun is NIGHT_SUN_Y[1] below the horizon. */
export function nightOf(frame: Pick<SkyFrame, 'sunDir'>) {
  const [a, b] = NIGHT_SUN_Y;
  const t = Math.min(1, Math.max(0, (frame.sunDir[1] - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The uniforms the patch declares, fresh. `skyHorizon` keeps the name render/aerialPerspective.js reads. */
export function oceanLookUniforms() {
  return {
    skyHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyLight: { value: new THREE.Color(0, 0, 0) },
    uFoamColor: { value: new THREE.Color(FOAM_HEX) },
    uNight: { value: 0 },
    uShallow: { value: new THREE.Color(SHALLOW_HEX) },
    uRipple: { value: seaPicture() },
    uDepth: { value: depthPicture },
  };
}

/** Copy the hour's light from a sky frame (render/mood.js skyFrameRef.current) into the uniforms. */
export function writeOceanLight(uniforms: Pick<ReturnType<typeof oceanLookUniforms>, 'skyHorizon' | 'uKeyDir' | 'uKeyLight' | 'uNight'>, frame: Pick<SkyFrame, 'skyHorizon' | 'keyDir' | 'keyColor' | 'keyIntensity' | 'sunDir'>) {
  uniforms.skyHorizon.value.copy(frame.skyHorizon);
  uniforms.uKeyDir.value.fromArray(frame.keyDir);
  uniforms.uKeyLight.value.copy(frame.keyColor).multiplyScalar(frame.keyIntensity * GLINT_GAIN);
  uniforms.uNight.value = nightOf(frame);
  return uniforms;
}

const f = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

const DECLARATIONS = [
  'uniform vec3 skyHorizon;',
  'uniform vec3 uKeyDir;',
  'uniform vec3 uKeyLight;',
  'uniform vec3 uFoamColor;',
  'uniform float uNight;',
  'uniform vec3 uShallow;',
  'uniform sampler2D uRipple;',
  'uniform sampler2D uDepth;',
  'uniform float uTime;',
  'varying float vFoam;',
  'varying vec3 vSea;', // world x, world z, and how high the wave stands
].join('\n');

const v2 = ([x, y]: readonly [number, number]) => `vec2(${f(x)}, ${f(y)})`;
const FOAM_INTO_ALBEDO = [
  `vec3 oA = texture2D(uRipple, vSea.xy * ${f(RIPPLES.a)} + uTime * ${v2(RIPPLES.driftA)}).rgb;`,
  `vec3 oB = texture2D(uRipple, vec2(vSea.y, -vSea.x) * ${f(RIPPLES.b)} + uTime * ${v2(RIPPLES.driftB)}).rgb;`,
  'vec2 oRip = (oA.xy - 0.5) * 2.0 + vec2(0.5 - oB.y, oB.x - 0.5) * 1.6;',
  `float oDepth = texture2D(uDepth, vSea.xy * ${f(1 / SPAN_M)}).r * ${f(RANGE_M)} - ${f(SHOAL_M)};`,
  `float oPale = 1.0 - smoothstep(${f(SHALLOWS.from)}, ${f(SHALLOWS.to)}, oDepth);`,
  // Light comes through a crest as it does through a shallow.
  'float oGlow = max(oPale * oPale, 0.42 * smoothstep(0.1, 1.9, vSea.z));',
  'diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, oGlow);',
  'float oFar = length(vViewPosition);',
  `float oShut = mix(smoothstep(${f(SEEN_THROUGH.deep[0])}, ${f(SEEN_THROUGH.deep[1])}, oFar), smoothstep(${f(SEEN_THROUGH.shallow[0])}, ${f(SEEN_THROUGH.shallow[1])}, oFar), oPale);`,
  `diffuseColor.a = mix(mix(0.5, 0.93, smoothstep(0.0, ${f(SHALLOWS.clear)}, oDepth)), 1.0, oShut);`,
  // Surf: a line that breathes at the water's edge, and rows of it coming in over the shoal.
  // Close by, the foam has holes finer than either layer.
  'vec3 oC = texture2D(uRipple, vSea.xy * 0.41 + uTime * vec2(0.03, -0.02)).rgb;',
  'float oNear = 1.0 - smoothstep(6.0, 40.0, oFar);',
  'float oFine = mix(0.55, oC.b, oNear);',
  'oRip += (oC.xy - 0.5) * 1.7 * oNear;',
  'float oLace = min(1.0, (oA.b * 0.65 + oB.b * 0.75) * (0.4 + 1.1 * oFine));',
  'float oIn = oDepth + (oA.x - 0.5) * 1.1;',
  'float oSurf = 1.0 - smoothstep(0.15, 0.75, oIn + 0.22 * sin(uTime * 0.9 + oB.y * 4.0)) + 0.8 * smoothstep(0.72, 1.0, sin(oIn * 3.1 + uTime * 1.15)) * (1.0 - smoothstep(0.7, 3.4, oDepth));',
  `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), uNight * ${f(NIGHT_DESAT)});`,
  `totalEmissiveRadiance *= 1.0 - uNight * ${f(NIGHT_EMISSIVE_DIM)};`,
  `float oFoam = clamp(vFoam * (0.25 + 1.1 * oLace) + oSurf * (0.35 + 0.9 * oLace), 0.0, 1.0) * ${f(FOAM_WEIGHT)};`,
  'diffuseColor.a = max(diffuseColor.a, oFoam);',
  'diffuseColor.rgb = mix(diffuseColor.rgb, uFoamColor, oFoam);',
  'totalEmissiveRadiance *= 1.0 - oFoam;',
].join('\n');

const RIPPLES_BEND = `normal = normalize(normal + (viewMatrix * vec4(oRip.x, 0.0, oRip.y, 0.0)).xyz * ${f(RIPPLES.bend)});`;

const SKY_AND_GLINT = [
  'vec3 oN = normalize(geometryNormal);',
  'vec3 oV = normalize(vViewPosition);',
  `float oFres = pow(1.0 - max(dot(oN, oV), 0.0), ${f(FRESNEL_POWER)});`,
  `gl_FragColor.rgb = mix(gl_FragColor.rgb, skyHorizon, oFres * ${f(FRESNEL_WEIGHT)} * (1.0 - oFoam));`,
  'vec3 oKey = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);',
  `float oGlint = smoothstep(${f(GLINT_LOBE[0])}, ${f(GLINT_LOBE[1])}, dot(reflect(-oV, oN), oKey));`,
  'gl_FragColor.rgb += uKeyLight * oGlint * (1.0 - oFoam);',
].join('\n');

function after(src: string, anchor: string, text: string) {
  const at = src.indexOf(anchor);
  if (at < 0 || src.indexOf(anchor, at + 1) >= 0) throw new Error(`patchOceanFragment: ${anchor} must occur exactly once`);
  return src.replace(anchor, `${anchor}\n${text}`);
}

/** Patch a MeshStandardMaterial fragment shader with the ocean's foam, sky Fresnel and key glint. Pure. */
export function patchOceanFragment(fragmentShader: string) {
  let out = `${DECLARATIONS}\n${fragmentShader}`;
  out = after(out, '#include <color_fragment>', FOAM_INTO_ALBEDO);
  out = after(out, '#include <normal_fragment_maps>', RIPPLES_BEND);
  out = after(out, '#include <opaque_fragment>', SKY_AND_GLINT);
  return out;
}
