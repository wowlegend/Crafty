import * as THREE from 'three';
import { FIREFLY_COLOR, moteNearFadeGlsl } from './motePresence.js';

// The light motes' material (render/LightMotes.jsx), apart from the component so render/webgpuRenderer.js can install
// its node twin without pulling the scene into its chunk.

/** The motes' box half-extents (metres): the cloud wraps in it, centred on the camera. */
export const MOTE_BOX = { w: 46, h: 26, d: 46 } as const;

/** Lateral sway amplitude (m). */
export const MOTE_SWAY_AMP = 1.6;

// Vertex shader: GPU billboarding (camera-facing quad) + slow drift, all wrapped in the box.
// `aSeed` packs the per-mote base position; `aPhase` packs (riseSpeed, swayFreq, swayPhase,
// twinkleSeed). The box origin (camera position) arrives via `uOrigin`. Motion uses `uTime`.
const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uOrigin;
  uniform vec3 uBox;        // half-extents (w,h,d)
  uniform float uScale;     // base quad scale (mood/tier-driven)
  attribute vec3 aSeed;     // base position within [-box, +box]
  attribute vec4 aPhase;    // x=riseSpeed y=swayFreq z=swayPhase w=twinkleSeed
  varying float vTwinkle;
  varying float vNear;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float rise = aPhase.x;
    float swayFreq = aPhase.y;
    float swayPhase = aPhase.z;

    // Gentle lateral sway so the cloud breathes (no straight-line march).
    float sway = sin(uTime * swayFreq + swayPhase) * ${MOTE_SWAY_AMP.toFixed(3)};
    float swayZ = cos(uTime * swayFreq * 0.7 + swayPhase) * ${(MOTE_SWAY_AMP * 0.6).toFixed(3)};

    // They live in the world, not on the camera: each leaves the box round it on one side and comes in on the other.
    vec3 drift = vec3(sway, uTime * rise, swayZ);
    vec3 worldCenter = uOrigin + mod(aSeed + drift - uOrigin + uBox, 2.0 * uBox) - uBox;
    vec3 side = abs(worldCenter - uOrigin) / uBox;

    // Soft twinkle (intensity oscillation) so motes shimmer subtly.
    vTwinkle = 0.55 + 0.45 * sin(uTime * (0.6 + aPhase.w) + aPhase.w * 9.0);

    // GPU billboard: place the instance centre in view space, then offset by the quad
    // corner so the quad always faces the camera. Per-mote size variance (0.6..1.4x) off
    // the twinkle seed gives depth — a few big soft bokeh motes among smaller ones.
    float sizeVar = 0.6 + aPhase.w * 0.8;
    vec4 mv = modelViewMatrix * vec4(worldCenter, 1.0);
    vNear = ${moteNearFadeGlsl('length(mv.xyz)')};
    vNear *= 1.0 - smoothstep(0.85, 1.0, max(side.x, max(side.y, side.z))); // unseen where it changes sides
    mv.xyz += position * uScale * sizeVar;
    gl_Position = projectionMatrix * mv;
  }
`;

// Fragment shader: a soft round additive dot, twinkle-modulated, faded near the camera (vNear). Radial feather (no
// hard quad edge) keeps a mote reading as a glow, not a square.
const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;
  varying float vNear;
  varying vec2 vUv;
  void main() {
    float d = distance(vUv, vec2(0.5));
    float a = smoothstep(0.5, 0.0, d);     // soft round falloff (bokeh dot)
    a = a * a;                               // tighten the core
    vec3 col = uColor * (1.1 + vTwinkle * 1.0);
    gl_FragColor = vec4(col, a * uOpacity * vNear * (0.6 + vTwinkle * 0.4));
  }
`;

export type MoteValues = ReturnType<typeof moteUniformValues>;
/** Either renderer's material: LightMotes writes both by the same names. */
export type MoteMaterial = THREE.Material & { uniforms: { [K in keyof MoteValues]: { value: MoteValues[K] } } };

/** The uniforms' starting values, shared by both materials. */
export function moteUniformValues() {
  return {
    uTime: 0,
    uOrigin: new THREE.Vector3(),
    uBox: new THREE.Vector3(MOTE_BOX.w, MOTE_BOX.h, MOTE_BOX.d),
    // KNOB (mote SIZE): base world-space quad scale (0.5 plane * this). Per-mote variance
    // (0.6..1.4x) applied in the vertex shader for depth. ~2.2 reads as soft warm BOKEH at
    // the 20-40m distances of the diorama view (verified live against the bright explore sky
    // — smaller is invisible because additive over a bright sky needs area to register).
    // Lower for finer dust, raise for chunkier orbs. THIS is the main "presence" lever.
    uScale: 2.2,
    uColor: new THREE.Color(FIREFLY_COLOR),
    uOpacity: 0,
  };
}

/** The motes' WebGL material; its uniforms are `material.uniforms`, which LightMotes writes each frame. */
function makeClassicMoteMaterial(): MoteMaterial {
  const uniforms = Object.fromEntries(Object.entries(moteUniformValues()).map(([k, v]) => [k, { value: v }]));
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }) as THREE.ShaderMaterial & MoteMaterial; // it keeps the very uniforms it is given
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.js installs the node twin
// (render/moteNodeMaterial.js) before the scene mounts.
let make = makeClassicMoteMaterial, makeMist: (floor: number) => MoteMaterial = makeClassicMoteMaterial;
export function setMoteMaterialFactory(motes: () => MoteMaterial, mist: typeof makeMist) { make = motes; makeMist = mist; }
/** The motes' material, from whichever factory is installed. */
export function makeMoteMaterial() { return make(); }
/** Large soft puffs that lie where their seeds say, in the space of whatever carries them (render/LordMist.tsx); its ground is at `floor` there. Under
 *  WebGL it is the motes' own. */
export function makeMistMaterial(floor: number) { return makeMist(floor); }
