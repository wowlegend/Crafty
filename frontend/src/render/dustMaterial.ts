import * as THREE from 'three';
import { PREMULTIPLIED } from './hazardMarkMaterial.ts';
import type { HazardMaterial } from './hazardMarkMaterial.ts';
import { grain, SPAN } from './grain.ts';
import { skyFrameRef } from './mood.js';
import { sightline } from './seeThrough.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';

// The dust a fight throws up (fight/dust.ts): one instanced quad a billow, in one draw. Each is a heap of round lobes with a shape of its own, painted
// once with which way every bit of it faces, so the sun lights one side of it and its underside stays dark; and it does not fade, it is torn apart from
// its rim inward as the air takes it. A billow is written once, when it is thrown, and flies by itself after that.

const CELL = 128;
let painted: THREE.DataTexture | null = null;
/** Four billows, two by two. Red and green: which way the surface faces, across and up. Blue: how far it stands out. Alpha: how thick it is. */
export function billows(): THREE.DataTexture {
  if (painted) return painted;
  const side = CELL * 2, px = new Uint8Array(side * side * 4), high = new Float32Array(CELL * CELL), thick = new Float32Array(CELL * CELL);
  let seed = 7;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let cell = 0; cell < 4; cell++) {
    high.fill(0); thick.fill(0);
    for (let k = 0; k < 46; k++) {
      // Wider than it is high, and flat below: a few great lobes low in the middle, many small ones heaped on them and trailing off to the sides.
      const big = k < 7, a = R() * 6.283, off = Math.sqrt(R()), r = big ? 0.24 + R() * 0.14 : 0.07 + R() * 0.13;
      const x = Math.cos(a) * off * (big ? 0.42 : 0.74), y = (Math.sin(a) * off * (big ? 0.2 : 0.42) - 0.1) * (1 - Math.abs(x) * 0.4), z = big ? 0 : (R() - 0.2) * 0.26;
      const from = (v: number) => Math.max(0, Math.floor(((v - r + 1) / 2) * CELL)), to = (v: number) => Math.min(CELL - 1, Math.ceil(((v + r + 1) / 2) * CELL));
      for (let j = from(y); j <= to(y); j++) for (let i = from(x); i <= to(x); i++) {
        const dx = ((i + 0.5) / CELL) * 2 - 1 - x, dy = ((j + 0.5) / CELL) * 2 - 1 - y, up = r * r - dx * dx - dy * dy;
        if (up <= 0) continue;
        const h = Math.sqrt(up), o = j * CELL + i, top = z + h + 0.3;
        high[o] = Math.max(high[o], top) + 0.06 * Math.min(high[o], top); // where two lobes meet the crease is soft
        thick[o] += h;
      }
    }
    const at = (i: number, j: number) => high[Math.min(CELL - 1, Math.max(0, j)) * CELL + Math.min(CELL - 1, Math.max(0, i))];
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const o = ((j + (cell >> 1) * CELL) * side + i + (cell & 1) * CELL) * 4, x = ((i + 0.5) / CELL) * 2 - 1, y = ((j + 0.5) / CELL) * 2 - 1;
      const w = Math.min(1, thick[j * CELL + i] * 4); // out past its rim it faces outward, so nothing dark is blended in there
      let nx = (at(i - 2, j) - at(i + 2, j)) * CELL / 8 * w * 0.6 + x * 0.5, ny = (at(i, j - 2) - at(i, j + 2)) * CELL / 8 * w * 0.6 + y * 0.5;
      const l = Math.hypot(nx, ny, 0.75); nx /= l; ny /= l;
      px[o] = (nx * 0.5 + 0.5) * 255; px[o + 1] = (ny * 0.5 + 0.5) * 255; px[o + 2] = Math.min(1, high[j * CELL + i]) * 255; px[o + 3] = (1 - Math.exp(-thick[j * CELL + i] * 2.6)) * 255;
    }
  }
  painted = new THREE.DataTexture(px, side, side, THREE.RGBAFormat);
  painted.magFilter = THREE.LinearFilter; painted.minFilter = THREE.LinearMipmapLinearFilter;
  painted.generateMipmaps = true;
  painted.needsUpdate = true;
  return painted;
}

/** What the fight writes each frame, under one name in both materials: its own clock, and the light on the dust. */
export interface DustUniforms {
  uTime: { value: number };
  /** The way to the sun or the moon, world, and what falls from it; what falls from the open sky, and from the ground. */
  uTo: { value: THREE.Vector3 }; uKey: { value: THREE.Vector3 }; uSky: { value: THREE.Vector3 }; uGround: { value: THREE.Vector3 };
}
export type DustMaterial = HazardMaterial<DustUniforms>;

const PI = Math.PI;
/** The light of this moment onto dust. */
export function lightDust(u: DustUniforms) {
  const f = skyFrameRef.current, { ambient: a, ambientIntensity: i, hemiSky: s, hemiGround: g, hemiIntensity: h, keyColor: k } = f, key = f.keyIntensity / PI;
  u.uTo.value.fromArray(f.keyDir);
  u.uKey.value.set(k.r * key, k.g * key, k.b * key);
  u.uSky.value.set(a.r * i + s.r * h, a.g * i + s.g * h, a.b * i + s.b * h).multiplyScalar(1 / PI);
  u.uGround.value.set(a.r * i + g.r * h, a.g * i + g.g * h, a.b * i + g.b * h).multiplyScalar(1 / PI);
  // Under the ground what light there is comes off the walls (world/caves/light.ts): with the sky's alone it hung there as black smoke.
  const under = inTheDark();
  if (under > 0) { u.uSky.value.add(_wall.set(0.5, 0.33, 0.22).multiplyScalar(under)); u.uGround.value.add(_wall.set(0.3, 0.19, 0.12).multiplyScalar(under)); }
}
const _wall = new THREE.Vector3();

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec4 uSight;
  attribute vec4 aFrom; // where and when it was thrown
  attribute vec4 aMove; // its speed (m/s), and how hard the air holds it
  attribute vec4 aLook; // its seed, its half size (m) when thrown and when gone (below nothing: it lies on the ground), its life (s)
  attribute vec4 aTone; // its colour, and how thick it is
  varying vec2 vAt;
  varying vec2 vCell;
  varying vec4 vLook; // cos and sin of its turn, share of its life, seed
  varying vec4 vTone;
  void main() {
    float t = uTime - aFrom.w, k = clamp(t / max(aLook.w, 0.001), 0.0, 1.0), seed = aLook.x;
    float gone = 1.0 - exp(-aMove.w * t);
    float size = mix(aLook.y, abs(aLook.z), 1.0 - (1.0 - k) * (1.0 - k) * (1.0 - k));
    vec3 at = aFrom.xyz + aMove.xyz * (gone / aMove.w) + vec3(0.0, (aLook.z < 0.0 ? size * 0.42 : 0.0) + 0.22 * t * t, 0.0);
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    // It rolls over itself the way it goes.
    float side = (modelViewMatrix * vec4(aMove.xyz, 0.0)).x;
    float turn = (fract(seed * 40.0) - 0.5) * (aLook.z < 0.0 ? 0.5 : 6.283) - clamp(side * 0.12, -0.5, 0.5) * gone;
    float c = cos(turn), s = sin(turn);
    vAt = uv * 2.0 - 1.0;
    vCell = vec2(step(0.5, fract(seed * 13.0)), step(0.5, fract(seed * 29.0)));
    vLook = vec4(c, s, k, seed);
    float sl = max(length(uSight.xyz), 0.001), sa = dot(mv.xyz, uSight.xyz) / sl;
    float clear = 1.0 - 0.8 * uSight.w * (1.0 - smoothstep(sl - 0.3, sl + 0.8, sa)) * (1.0 - smoothstep(0.8, 2.1, length(mv.xyz - uSight.xyz * (sa / sl))));
    clear *= smoothstep(0.4, 1.2 + 1.2 * uSight.w, length(mv.xyz)); // at the lens one would be the whole picture
    vTone = vec4(aTone.rgb, aTone.w * clear);
    mv.xy += vec2(position.x * c - position.y * s, position.x * s + position.y * c) * 2.0 * size;
    mv.xyz *= 1.0 - min(0.3, 0.5 * size / max(0.5, length(mv.xyz))); // nearer on the same ray: the ground does not cut it with a straight edge
    gl_Position = t >= 0.0 && t < aLook.w ? projectionMatrix * mv : vec4(0.0, 0.0, -99999.0, 1.0);
  }
`;
const fragmentShader = /* glsl */ `
  uniform sampler2D uBillow; uniform sampler2D uGrain;
  uniform vec3 uTo; uniform vec3 uKey; uniform vec3 uSky; uniform vec3 uGround;
  varying vec2 vAt; varying vec2 vCell; varying vec4 vLook; varying vec4 vTone;
  void main() {
    vec4 b = texture2D(uBillow, (vAt * 0.49 + 0.5 + vCell) * 0.5);
    float k = vLook.z;
    float torn = texture2D(uGrain, (vAt * (2.2 - k * 0.7) + vLook.w * 61.0) / ${SPAN.toFixed(1)}).g;
    float left = b.a * (0.55 + 0.9 * torn) - k * k * 1.15; // the air eats it from its rim and its thin places
    float a = smoothstep(0.04, 0.62 + 0.3 * k, left) * vTone.w * smoothstep(0.0, 0.04, k);
    if (a < 0.004) discard;
    vec2 f = b.rg * 2.0 - 1.0 + (torn - 0.5) * 0.5;
    vec3 n = normalize(vec3(f.x * vLook.x - f.y * vLook.y, f.x * vLook.y + f.y * vLook.x, 0.75));
    vec3 to = normalize((viewMatrix * vec4(uTo, 0.0)).xyz), up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float on = clamp(dot(n, to) * 0.62 + 0.38, 0.0, 1.0), deep = 0.3 + 0.7 * b.b;
    float through = max(0.0, -to.z) * (1.0 - left) * 0.7; // with the sun behind it the thin of it glows
    vec3 light = uKey * (on * on * 1.25 * deep + through) + mix(uGround, uSky, dot(n, up) * 0.5 + 0.5) * deep;
    gl_FragColor = vec4(vTone.rgb * light * 1.3 * a, a); // light goes round and round in dust before it leaves
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const dustUniforms = (): DustUniforms => ({
  uTime: { value: 0 }, uTo: { value: new THREE.Vector3(0, 1, 0) }, uKey: { value: new THREE.Vector3(1, 1, 1) }, uSky: { value: new THREE.Vector3(1, 1, 1) }, uGround: { value: new THREE.Vector3(1, 1, 1) },
});
function classic(): DustMaterial {
  const uniforms = { ...dustUniforms(), uSight: sightline, uBillow: { value: billows() }, uGrain: { value: grain() } };
  return Object.assign(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...PREMULTIPLIED }), { uniforms });
}

// WebGPURenderer draws no ShaderMaterial: render/webgpuRenderer.ts installs the node twin before the scene mounts.
let make: () => DustMaterial = classic;
export function setDustMaterialFactory(m: typeof make) { make = m; }
export const makeDustMaterial = () => make();
