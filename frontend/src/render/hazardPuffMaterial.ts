import * as THREE from 'three';
import { NOISE_GLSL, PREMULTIPLIED } from './hazardMarkMaterial.ts';
import type { HazardMaterial } from './hazardMarkMaterial.ts';

// Fire, smoke and dust of the monsters' hazards (systems/MobHazardSystem.tsx): one instanced quad a puff, in one draw. A
// puff is written once, when it is born, and flies by itself after that: its place, its size and its fading are all read
// off the hazards' clock, which is the world's, so a hitstop holds the flames with everything else.

/** What a puff is, the whole part of aLook.x; the part behind the point is how thick a puff of dust or smoke is, 0..0.9. */
export const PUFF = Object.freeze({ matter: 0, tongue: 1, ball: 2, burst: 3, ember: 4 });

const vertexShader = /* glsl */ `
  uniform float uTime;
  attribute vec4 aFrom; // where and when it was born
  attribute vec4 aMove; // its speed (m/s), and what pulls it up or down (m/s2)
  attribute vec4 aLook; // what it is, its seed, its size (m) when born and when gone
  attribute vec4 aTone; // its colour, and its life (s)
  varying vec2 vAt;
  varying vec4 vLook;   // what, thickness, seed, share of its life
  varying vec4 vTone;   // colour, age (s)
  void main() {
    float t = uTime - aFrom.w;
    float life = aTone.w;
    float k = clamp(t / max(life, 0.001), 0.0, 1.0);
    float what = floor(aLook.x);
    vAt = uv * 2.0 - 1.0;
    vLook = vec4(what, fract(aLook.x) / 0.9, aLook.y, k);
    vTone = vec4(aTone.rgb, t);
    // Air holds dust and burning gas back, and a thrown ball hardly at all.
    float drag = what < 0.5 ? 2.6 : what > 3.5 ? 0.7 : what > 2.5 ? 2.2 : 0.0;
    float way = drag > 0.0 ? (1.0 - exp(-drag * t)) / drag : t;
    vec3 at = aFrom.xyz + aMove.xyz * way + vec3(0.0, 0.5 * aMove.w * t * t, 0.0);
    float size = mix(aLook.z, aLook.w, 1.0 - (1.0 - k) * (1.0 - k));
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    float turn = aLook.y * 6.283 + k * (aLook.y - 0.5) * 1.6;
    vec2 q = vec2(position.x * cos(turn) - position.y * sin(turn), position.x * sin(turn) + position.y * cos(turn));
    if (what > 0.5 && what < 1.5) {
      // A tongue stands on the ground, turned to the eye, and leaps.
      float alive = smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(life - 0.7, life, t));
      float leap = 1.0 + 0.16 * sin(t * 11.0 + aLook.y * 40.0) + 0.1 * sin(t * 17.0 + aLook.y * 90.0);
      mv.xyz += vec3(position.x * aLook.z * 0.8, 0.0, 0.0) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * (position.y + 0.5) * aLook.z * alive * leap;
    } else {
      mv.xy += q * size;
    }
    // Drawn as if half its size nearer, on the same ray: the ground it sits on does not cut it with a straight edge.
    mv.xyz *= 1.0 - min(0.4, 0.4 * size / max(0.5, length(mv.xyz)));
    gl_Position = t >= 0.0 && t < life ? projectionMatrix * mv : vec4(0.0, 0.0, -99999.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLight; // what falls on dust and smoke
  varying vec2 vAt;
  varying vec4 vLook;
  varying vec4 vTone;
  ${NOISE_GLSL}
  vec3 blaze(float heat) {
    vec3 c = mix(vec3(0.7, 0.03, 0.004), vec3(1.0, 0.17, 0.018), smoothstep(0.08, 0.45, heat));
    return mix(c, vec3(1.0, 0.6, 0.16), smoothstep(0.5, 0.95, heat)) * (0.9 + 1.2 * heat);
  }
  void main() {
    float what = vLook.x;
    float seed = vLook.z;
    float k = vLook.w;
    float t = vTone.w;
    vec2 swirl = what > 0.5 && what < 1.5 ? vec2(vAt.x * 1.5, vAt.y * 1.1 - t * 2.4) : vAt * 1.7 + vec2(0.0, -t * (what < 0.5 ? 0.4 : 1.6));
    float n = rough(swirl + seed * 37.0);
    float d = length(vAt);
    vec3 color;
    float a;
    float cover;
    if (what < 0.5) {
      a = (1.0 - smoothstep(0.2, 0.95, d + (n - 0.5) * 0.9)) * vLook.y * smoothstep(0.0, 0.05, k) * (1.0 - k * k) * (1.0 - k * 0.6);
      color = vTone.rgb * uLight * (0.62 + 0.7 * n);
      cover = 1.0;
    } else if (what < 1.5) {
      float y = vAt.y * 0.5 + 0.5;
      float x = abs(vAt.x + (n - 0.5) * 1.1 * y);
      // Its foot is round and thins away: where grass stands before the ground a straight edge would show.
      float wide = 0.78 * pow(1.0 - y, 0.75) * smoothstep(-0.08, 0.2, y);
      float heat = (1.0 - smoothstep(0.2, 1.0, x / max(wide, 0.001))) * (1.0 - y * 0.62) * (0.55 + 0.75 * n) * smoothstep(0.0, 0.16, y);
      a = smoothstep(0.04, 0.34, heat);
      color = blaze(heat);
      cover = 0.5;
    } else if (what < 2.5) {
      float heat = 1.0 - smoothstep(0.05, 0.95, d + (n - 0.5) * 0.55);
      a = smoothstep(0.02, 0.3, heat);
      color = blaze(heat * 1.05) * 1.25;
      cover = 0.75;
    } else if (what < 3.5) {
      float body = 1.0 - smoothstep(0.15, 0.95, d + (n - 0.5) * 0.9);
      float heat = body * (1.0 - k) * (0.6 + 0.6 * n);
      a = smoothstep(0.02, 0.3, body) * (1.0 - k * k);
      color = mix(vec3(0.05, 0.04, 0.038) * (uLight + 0.12), blaze(heat), smoothstep(0.06, 0.24, heat));
      cover = 0.4 + 0.5 * k;
    } else {
      float dot1 = max(0.0, 1.0 - d);
      a = dot1 * dot1 * (1.0 - k);
      color = vTone.rgb * 3.0;
      cover = 0.2;
    }
    if (a < 0.004) discard;
    gl_FragColor = vec4(color * a, cover * a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** What the system writes each frame, under one name in both materials: the hazards' clock, and what falls on dust and smoke. */
export interface PuffUniforms {
  uTime: { value: number };
  uLight: { value: THREE.Vector3 };
}

/** The puffs' WebGL material. */
function makeClassicHazardPuffMaterial(): HazardMaterial<PuffUniforms> {
  const uniforms: PuffUniforms = { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 1, 1) } };
  return Object.assign(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...uniforms }, ...PREMULTIPLIED }), { uniforms });
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.js installs the node twin before the scene mounts.
let make = makeClassicHazardPuffMaterial;
export function setHazardPuffMaterialFactory(m: typeof make) { make = m; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const hazardPuffMaterialFactory = () => make;
/** The puffs' material from whichever factory is installed. */
export function makeHazardPuffMaterial() { return make(); }
