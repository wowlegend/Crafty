import * as THREE from 'three';
import { sightline } from './seeThrough.ts';

// The material of the monsters' marks on the ground (systems/MobHazardSystem.tsx): every ring, lane and burning patch is
// one sheet of one mesh (render/groundDrape.ts lays them), and this draws each from its cell and its slot's numbers.
//
// Danger is one language: hot red-orange, an outline at the full reach from the first moment, a fill that grows to meet
// it at the strike, and a low wall of light on the rim, which is what an eye near the ground sees of a ring ten metres off.
// Colours leave here multiplied by their own opacity, so a mark both covers bright grass by day and glows by night.

/** The sheets one mesh holds: twelve marks, then eight fires. */
export const MARK_SLOTS = 20;
/** What a slot draws, uMark.x. */
export const MARK_LOOK = Object.freeze({ ring: 0, lane: 2, fire: 3 });

/** Value noise, two octaves, for this material and the puffs' (render/hazardPuffMaterial.ts). */
export const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float rough(vec2 p) { return noise21(p) * 0.65 + noise21(p * 2.3 + 7.1) * 0.35; }
`;

const vertexShader = /* glsl */ `
  uniform vec4 uMark[${MARK_SLOTS}]; // look, reach (m), fill 0..1, opacity
  uniform vec4 uMore[${MARK_SLOTS}]; // length (m), flash 0..1, seed, the rim wall's height (m)
  attribute vec4 aCell;              // metres in the mark's own plane, standing up, slot
  varying vec3 vCell;
  varying vec4 vMark;
  varying vec4 vMore;
  uniform vec4 uSight;
  varying vec2 vStep;                // metres from where the hero stands
  varying float vNear;               // how far from the lens, 1 at the hero
  void main() {
    int slot = int(aCell.w + 0.5);
    vCell = aCell.xyz;
    vMark = uMark[slot];
    vMore = uMore[slot];
    vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, aCell.z * vMore.w, 0.0), 1.0);
    vNear = length(mv.xyz) / max(length(uSight.xyz), 0.001);
    vStep = ((mv.xyz - uSight.xyz) * mat3(viewMatrix)).xz;
    // Nearer the eye by a hair along the same ray: the ground it lies on never shows through it.
    mv.xyz *= 0.985;
    gl_Position = vMark.w > 0.0 ? projectionMatrix * mv : vec4(0.0, 0.0, -99999.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vCell;
  varying vec4 vMark;
  varying vec4 vMore;
  uniform vec4 uSight;
  varying vec2 vStep;
  varying float vNear;
  ${NOISE_GLSL}
  void main() {
    float reach = vMark.y;
    float fill = vMark.z;
    float flash = vMore.y;
    float out1 = length(vCell.xy);
    float px = fwidth(out1);
    float pa = fwidth(vCell.x);
    float pb = fwidth(vCell.y);
    float n = rough(vCell.xy * 1.6 + vMore.z * 9.0 + vec2(uTime * 0.22, -uTime * 0.16));
    vec3 color;
    float a;
    float cover = 0.6;
    if (vCell.z > 0.001) {
      float low = 1.0 - vCell.z;
      a = low * low * (0.34 + 0.4 * fill) * (0.7 + 0.6 * n) * mix(1.0, smoothstep(0.75, 1.1, vNear), uSight.w); // no curtain before the hero
      color = mix(vec3(0.95, 0.03, 0.008), vec3(1.0, 0.17, 0.025), low * (0.3 + 0.5 * fill)) * 1.15;
      cover = 0.35;
    } else if (vMark.x > 2.5) {
      // A burning patch: charred ground with fire in its cracks, and the same rim as every other danger.
      float d = out1 / reach;
      float charred = 1.0 - smoothstep(0.72, 0.98, d + (n - 0.5) * 0.5);
      float vein = rough(vCell.xy * 2.6 + vMore.z * 5.0);
      float glow = pow(1.0 - abs(vein * 2.0 - 1.0), 7.0) * (0.6 + 0.4 * sin(uTime * 5.0 + vein * 20.0 + vMore.z * 6.0));
      float w = max(0.07, px * 1.5);
      float rim = 1.0 - smoothstep(w * 0.6, w * 1.4, abs(reach - w - out1));
      color = vec3(1.0, 0.3, 0.05) * glow * charred * 2.4 + vec3(1.0, 0.06, 0.012) * rim * 1.1 + vec3(1.0, 0.22, 0.03) * charred * (1.0 - d) * 0.35;
      a = 1.0;
      cover = max(charred * 0.78, rim * 0.85);
    } else {
      float rim;
      float inside;
      float behind;
      float mark = 0.0;
      if (vMark.x > 1.5) {
        float w = max(0.09, max(pa, pb) * 1.5);
        rim = 1.0 - smoothstep(w * 0.6, w * 1.4, min(reach - abs(vCell.y), min(vCell.x, vMore.x - vCell.x)));
        behind = vMore.x * fill - vCell.x;
        inside = smoothstep(-pa, pa, behind);
        // Arrowheads that point the way it will come.
        float c = fract((vCell.x + abs(vCell.y) * 0.9) / 1.7 - uTime * 0.9);
        mark = smoothstep(0.5, 0.62, c) * (1.0 - smoothstep(0.86, 0.98, c)) * (0.16 + 0.3 * inside);
      } else {
        float w = max(0.1, px * 1.6);
        rim = 1.0 - smoothstep(w * 0.6, w * 1.4, reach - out1);
        behind = reach * fill - out1;
        inside = smoothstep(-px, px, behind);
      }
      cover = 0.55 + 0.4 * rim;
      float edge = inside * exp(-max(behind, 0.0) * 2.4);
      a = max(rim * 0.95, 0.07 + mark + inside * (0.05 + 0.2 * n) + edge * 0.42);
      // The strike: the whole mark white hot for a blink, then broken up from its thin places.
      if (flash > 0.0) a = smoothstep(0.0, 0.35, n * 0.8 + flash * 1.1 - 0.72) * (0.35 + 0.65 * flash);
      float hot = clamp(edge * 0.9 + rim * 0.3 + flash, 0.0, 1.0);
      color = mix(vec3(0.95, 0.028, 0.008), vec3(1.0, 0.2, 0.03), hot) * (0.95 + edge * 0.6 + flash * 1.4);
    }
    // It lies over the grass, higher than a foot: round the feet of the hero one sees, the ground is left as it is.
    a = min(a, 1.0) * vMark.w * mix(1.0, smoothstep(0.32, 0.74, length(vStep)), uSight.w);
    // A lens low in the grass is under the sheet, and from there it stood across the picture as a wall. (A lane's corners run the other way about.)
    bool lane = abs(vMark.x - ${MARK_LOOK.lane}.0) < 0.5;
    if (a < 0.004 || (vCell.z < 0.001 && gl_FrontFacing != lane)) discard;
    gl_FragColor = vec4(color * a, cover * a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** What both materials share: colours already multiplied by their opacity, laid over the ground and never written to depth. */
export const PREMULTIPLIED = Object.freeze({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
});

/** What the system writes each frame, under one name in both materials. */
export interface MarkUniforms {
  /** The hazards' clock, seconds. */
  uTime: { value: number };
  /** Where the hero stands from the lens (render/seeThrough.ts). */
  uSight?: { value: THREE.Vector4 };
  /** Each slot's look, reach (m), fill 0..1 and opacity. */
  uMark: { value: THREE.Vector4[] };
  /** Each slot's length (m), flash 0..1, seed, and the rim wall's height (m). */
  uMore: { value: THREE.Vector4[] };
}
export type HazardMaterial<U> = THREE.Material & { uniforms: U };

/** The uniforms' starting values, one vec4 of each kind a slot. */
export function markSlots() {
  return Array.from({ length: MARK_SLOTS }, () => new THREE.Vector4());
}

/** The marks' WebGL material. Its uniforms are written each frame by the system. */
function makeClassicHazardMarkMaterial(): HazardMaterial<MarkUniforms> {
  const uniforms: MarkUniforms = { uSight: sightline, uTime: { value: 0 }, uMark: { value: markSlots() }, uMore: { value: markSlots() } };
  return Object.assign(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...uniforms }, ...PREMULTIPLIED, forceSinglePass: true }), { uniforms });
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.js installs the node twin before the scene mounts.
let make = makeClassicHazardMarkMaterial;
export function setHazardMarkMaterialFactory(m: typeof make) { make = m; }
/** The marks' material from whichever factory is installed. */
export function makeHazardMarkMaterial() { return make(); }
