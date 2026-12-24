import * as THREE from 'three';
import { grain, SPAN } from './grain.ts';
import { hearthGlowRef } from './hearthGlow.ts';
import { WIND_DIR, wind } from './wind.ts';
import { worldNow } from '../game/worldClock.ts';

// The Hearth's fire under WebGL: its flame and its sparks, on the same quads as render/hearthFireNode.ts and by the same sums, so home burns alike on
// every device. The noise is read from its picture (render/grain.ts), two looks a dot: an old phone draws this. The chimneys' smoke is WebGPU's alone.

const shared = { uTime: { value: 0 }, uFlame: { value: 1 }, uWind: { value: new THREE.Vector2() }, uGrain: { value: null as THREE.Texture | null } };
/** Before it is drawn: how high the fire burns and how the wind leans it. */
function now() {
  const t = wind.time, gust = 0.5 + 0.5 * Math.sin(t * 1.7 + Math.sin(t * 0.23) * 1.6);
  shared.uTime.value = (worldNow() / 1000) % 3600;
  shared.uFlame.value = hearthGlowRef.current;
  shared.uWind.value.set(WIND_DIR[0], WIND_DIR[1]).multiplyScalar(wind.strength * (0.25 + 0.75 * gust));
}

function lit(name: string, vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters) {
  shared.uGrain.value ??= grain();
  const m = new THREE.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: false, ...more });
  m.name = name;
  m.onBeforeRender = now;
  return m;
}

const VARY = /* glsl */ `varying vec2 vUv; varying vec2 vOwn; uniform float uTime; uniform float uFlame; uniform vec2 uWind;`;
const ENTER = /* glsl */ `attribute vec3 aBase; attribute vec4 aPuff; ${VARY}`;
const LEAVE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Sheets of flame: `aBase` the foot (world), `aPuff` its own time, metres across, metres high, how bright. */
const flame = () => lit('hearth flame', /* glsl */ `${ENTER}
  void main() {
    vUv = uv; vOwn = aPuff.xw;
    float up = position.y + 0.5;
    vec2 eye = normalize(cameraPosition.xz - aBase.xz);
    vec3 at = aBase + vec3(eye.y * position.x * aPuff.y, up * aPuff.z * mix(0.3, 1.0, uFlame), -eye.x * position.x * aPuff.y);
    at.xz += uWind * up * up * 0.55;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }`, /* glsl */ `${VARY}
  uniform sampler2D uGrain;
  float torn(vec2 p) { return texture2D(uGrain, p / ${SPAN.toFixed(1)}).g; }
  void main() {
    float t = uTime * 1.15 + vOwn.x * 17.0, x = vUv.x * 2.0 - 1.0, y = vUv.y;
    // It sways as a whole, and swirls more the higher it has climbed.
    x += (torn(vec2(x * 1.3 + vOwn.x * 9.0, y * 1.7 - t * 1.4)) - 0.5) * y * 1.7;
    float belly = mix(0.62, 0.08, smoothstep(0.08, 1.0, y)) * smoothstep(-0.12, 0.12, y);
    // Tongues torn upward.
    float tear = torn(vec2(x * 3.4 + vOwn.x * 3.0, y * 2.2 - t * 2.5));
    float heat = 1.0 - abs(x) / (belly + 0.02) + (tear - 0.55) * mix(0.7, 2.3, y) - y * 0.5;
    float a = smoothstep(0.0, 0.42, heat) * smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.86, 1.0, y));
    if (a < 0.004) discard;
    vec3 c = mix(vec3(1.0, 0.13, 0.015), vec3(2.1, 0.62, 0.07), smoothstep(0.05, 0.4, heat));
    c = mix(c, vec3(3.0, 1.55, 0.32), smoothstep(0.35, 0.78, heat));
    c = mix(c, vec3(3.6, 2.7, 1.15), smoothstep(0.75, 1.25, heat) * (1.0 - y));
    // The blue-violet hush at its very foot, where the gas has not caught yet.
    c = mix(c, vec3(0.9, 0.35, 0.5), (1.0 - smoothstep(0.02, 0.16, y)) * 0.5);
    float on = smoothstep(0.02, 0.12, uFlame);
    gl_FragColor = vec4(c * a * vOwn.y * on, a * 0.62 * on);${LEAVE}
  }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });

/** Sparks from it, rising quickly and going out. */
const embers = () => lit('embers', /* glsl */ `${ENTER}
  void main() {
    vUv = uv;
    float life = fract(uTime * (aPuff.y * 0.16 + 0.22) + aPuff.x), a = aPuff.z * 6.283, swirl = sin(life * 8.0 + a * 3.0) * 0.3;
    vOwn = vec2(life, 0.0);
    vec3 at = aBase + vec3(cos(a) * (life * 0.8 + 0.18) + swirl, life * 3.6 + 0.4, sin(a) * (life * 0.8 + 0.18) - swirl);
    at.xz += uWind * life * 2.4;
    vec4 mv = viewMatrix * vec4(at, 1.0);
    mv.xy += vec2(position.x - position.y, position.x + position.y) * 0.707 * 0.055 * (1.2 - life);
    gl_Position = projectionMatrix * mv;
  }`, /* glsl */ `${VARY}
  void main() {
    vec2 q = abs(vUv - 0.5);
    float glow = clamp(1.0 - max(q.x, q.y) * 2.0, 0.0, 1.0) * (1.0 - vOwn.x) * smoothstep(0.0, 0.08, vOwn.x) * smoothstep(0.05, 0.3, uFlame);
    gl_FragColor = vec4(mix(vec3(6.0, 2.6, 0.6), vec3(3.0, 0.5, 0.1), vOwn.x), glow);${LEAVE}
  }`, { blending: THREE.AdditiveBlending });

export const hearthFire = Object.freeze({ flame, embers });
