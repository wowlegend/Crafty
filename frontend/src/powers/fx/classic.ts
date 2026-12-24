// classic.ts: the powers' materials for the WebGL renderer, the twins of fx/node.ts term for term (fx/looks.ts says what each draws).
import * as THREE from 'three';
import { grain, SPAN } from '../../render/grain.ts';
import type { Looks } from './looks.ts';

const NOISE = /* glsl */ `
  // A kind that came through a varying is not quite the number it was.
  #define IS(kind, k) (abs(kind - k) < 0.5)
  uniform sampler2D uGrain;
  float noise(vec2 p) { return texture2D(uGrain, p / ${SPAN}.0).r; }
  float fbm(vec2 p) { return texture2D(uGrain, p / ${SPAN}.0).g; }
`;
const made = (name: string, vertexShader: string, fragmentShader: string, more: Record<string, { value: unknown }> = {}) => {
  const uTime = { value: 0 };
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime, uGrain: { value: grain() }, ...more }, vertexShader: `uniform float uTime;\n${vertexShader}`, fragmentShader: `uniform float uTime;\n${NOISE}\n${fragmentShader}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.name = `powers ${name}`;
  return Object.assign(m, { uTime });
};

export const looks: Looks = {
  motes: () => made('motes', /* glsl */ `
    attribute vec4 aPos, aVel, aTint, aHow;
    varying float vU, vKind, vSeed; varying vec3 vTint; varying vec2 vUv;
    void main() {
      vUv = uv; vTint = aTint.xyz; vKind = aHow.w; vSeed = fract(aPos.w * 13.7);
      float age = uTime - aPos.w, u = age / max(aVel.w, 0.001);
      vU = u;
      if (age < 0.0 || u >= 1.0) { gl_Position = vec4(0, 0, -99999, 1); return; }
      float slow = exp(-aHow.y * age), gone = aHow.y > 0.01 ? (1.0 - slow) / max(aHow.y, 0.01) : age;
      vec3 sway = vec3(sin(age * 3.1 + aPos.w * 91.0), 0, cos(age * 2.7 + aPos.w * 57.0)) * (vKind == 2.0 ? age * 0.35 : vKind == 3.0 ? age * 0.2 : 0.0);
      vec3 at = aPos.xyz + aVel.xyz * gone + vec3(0, -0.5 * aHow.x * age * age, 0) + sway;
      vec3 speed = aVel.xyz * slow + vec3(0, -aHow.x * age, 0);
      vec4 mv = modelViewMatrix * vec4(at, 1);
      vec2 dir = (viewMatrix * vec4(speed, 0)).xy;
      float len = length(dir);
      vec2 along = len > 0.02 ? dir / max(len, 0.02) : vec2(0, 1);
      float grow = vKind == 4.0 ? mix(0.45, 1.7, sqrt(max(u, 0.0))) : vKind == 0.0 ? 1.0 + u * 0.5 : 1.0 - u * u;
      float wide = aTint.w * grow * (0.18 + 0.82 * smoothstep(0.1, 2.6, -mv.z)), lng = wide * (1.0 + aHow.z * len);
      mv.xy += vec2(along.y, -along.x) * position.x * wide + along * position.y * lng;
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */ `
    varying float vU, vKind, vSeed; varying vec3 vTint; varying vec2 vUv;
    void main() {
      vec2 p = (vUv - 0.5) * 2.0;
      float d = length(p), left = 1.0 - vU, soft = smoothstep(1.0, 0.0, d), core = smoothstep(0.45, 0.0, d);
      if (IS(vKind, 4.0)) {
        float cloud = fbm(p * 1.5 + vec2(vSeed * 50.0, vU * 1.4));
        float puff = smoothstep(0.12, 0.62, soft * (cloud + 0.35)) * smoothstep(0.0, 0.12, vU) * (left * left * 0.5 + left * 0.5);
        gl_FragColor = vec4(vTint * (cloud * 0.55 + 0.62) * puff * 0.5, puff * 0.5);
        return;
      }
      float light = IS(vKind, 0.0) ? soft * soft * 1.25 : soft * soft * 0.8 + core * 1.6;
      if (IS(vKind, 3.0)) light = clamp(max(1.0 - abs(p.x) * 7.0, 1.0 - abs(p.y) * 7.0), 0.0, 1.0) * soft + core;
      if (IS(vKind, 2.0)) light *= 0.7 + 0.3 * sin(vU * 60.0 + vSeed * 40.0);
      light *= IS(vKind, 0.0) ? left * left : min(1.0, left * 1.4);
      gl_FragColor = vec4(mix(vTint, vec3(1), core * (IS(vKind, 0.0) ? 0.12 : 0.6)) * light * (IS(vKind, 0.0) ? 0.62 : 1.9), IS(vKind, 5.0) ? light * 0.4 : 0.0);
    }`),

  flames: () => made('flames', /* glsl */ `
    attribute vec4 aAt, aLook, aTint;
    varying vec4 vLook, vTint; varying float vSeed; varying vec2 vUv;
    void main() {
      vUv = uv; vLook = aLook; vTint = aTint; vSeed = aAt.w;
      vec3 to = cameraPosition - aAt.xyz;
      vec3 side = normalize(cross(vec3(0, 1, 0), vec3(to.x, 0.0001, to.z)));
      vec3 world = aAt.xyz + side * (position.x * aLook.x + aLook.w * (position.y + 0.5)) + vec3(0, (position.y + 0.5) * aLook.y, 0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1);
    }`, /* glsl */ `
    varying vec4 vLook, vTint; varying float vSeed; varying vec2 vUv;
    void main() {
      float t = uTime + vSeed * 37.0, y = vUv.y, x = (vUv.x - 0.5) * 2.0;
      float n = fbm(vec2(x * 1.7 + vSeed * 17.0, y * 1.9 - t * 1.9)), n2 = fbm(vec2(x * 3.6 - vSeed * 9.0, y * 3.4 - t * 3.1));
      float bend = (n - 0.5) * (y * 1.5 + 0.15);
      float wide = pow(max(1.0 - y, 0.0), 0.75) * 0.86 * (smoothstep(0.0, 0.16, y) * 0.35 + 0.65);
      float torn = 1.0 - abs(x + bend) / max(wide, 0.02) + (n2 - 0.55) * 0.9 - y * 0.55;
      float a = smoothstep(0.0, 0.34, torn) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.72, y) * vLook.z;
      float heat = clamp(torn * 1.35 - y * 0.35, 0.0, 1.0);
      vec3 body = mix(vTint.xyz * vec3(0.85, 0.42, 0.5), vTint.xyz * 1.25, smoothstep(0.05, 0.4, heat));
      vec3 c = mix(body, mix(vec3(1.5, 0.78, 0.16), vec3(0.8, 1.1, 1.6), vTint.w), smoothstep(0.42, 0.95, heat));
      gl_FragColor = vec4(c * a * (heat * 0.55 + 0.72), a * 0.82);
    }`),

  rings: () => {
    const m = made('rings', /* glsl */ `
    attribute vec4 aAt, aTint, aHow;
    varying vec4 vTint, vHow; varying vec2 vUv;
    void main() {
      vUv = uv; vTint = aTint; vHow = aHow;
      float x = position.x * 2.0 * aAt.w, z = position.y * 2.0 * aAt.w;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.xyz + vec3(x, -(x * aHow.y + z * aHow.z), z), 1);
    }`, /* glsl */ `
    varying vec4 vTint, vHow; varying vec2 vUv;
    void main() {
      vec2 p = (vUv - 0.5) * 2.0;
      float d = length(p), a = atan(p.y, p.x), u = vTint.w, left = 1.0 - u, kind = vHow.w, seed = vHow.x * 40.0;
      float ran = (1.0 - left * left * left) * 0.96;
      float at = (IS(kind, 3.0) ? (1.0 - ran) * 0.96 : ran) + (noise(vec2(a * 3.2 + seed, u * 3.0)) - 0.5) * 0.06;
      float front = smoothstep(0.07, 0.0, abs(d - at)) * smoothstep(1.0, 0.93, d);
      float trail = d < at ? smoothstep(0.55, 0.0, at - d) : 0.0;
      float rays = pow(noise(vec2(a * 9.0 + seed, d * 2.0 - u * 2.0)), 2.0);
      float scar = pow(1.0 - abs((noise(vec2(a * 2.6 + seed, d * 5.0)) - 0.5) * 2.0), 9.0);
      float lines = IS(kind, 2.0) ? scar * trail * 2.4 : IS(kind, 4.0) ? scar * trail * 1.4 : 0.0;
      float glow = (front * 0.95 + trail * (rays * 0.75 + 0.12) * 0.7 + lines) * left * min(1.0, smoothstep(0.0, 0.06, u) + 0.4);
      gl_FragColor = vec4(mix(vTint.xyz, vec3(1), min(pow(front, 3.0) * 0.35 + lines * 0.22, 0.6)) * glow * 1.5, min(glow * (IS(kind, 4.0) ? 0.4 : 0.12), 0.6));
    }`);
    m.polygonOffset = true;
    m.polygonOffsetFactor = -4;
    m.polygonOffsetUnits = -4;
    return m;
  },

  beams: () => made('beams', /* glsl */ `
    attribute vec2 aUv; attribute vec4 aTint;
    varying vec2 vBeam; varying vec4 vTint;
    void main() { vBeam = aUv; vTint = aTint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1); }`, /* glsl */ `
    varying vec2 vBeam; varying vec4 vTint;
    void main() {
      float x = abs(vBeam.x), core = smoothstep(0.26, 0.05, x), glow = pow(max(1.0 - x, 0.0), 2.6);
      float run = noise(vec2(vBeam.y * 3.0 - uTime * 26.0, vBeam.x * 2.0)) * 0.5 + 0.75;
      gl_FragColor = vec4(mix(vTint.xyz, vec3(1), core) * (core * 2.2 + glow * 0.6 * run) * vTint.w, min(core * vTint.w * 0.5, 0.6));
    }`),

  star: () => made('star', /* glsl */ `
    attribute vec4 aAt, aHow;
    varying vec4 vHow; varying vec2 vUv;
    void main() {
      vUv = uv; vHow = aHow;
      vec4 mv = modelViewMatrix * vec4(aAt.xyz, 1);
      mv.xy += position.xy * aAt.w * 2.0;
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */ `
    varying vec4 vHow; varying vec2 vUv;
    void main() {
      vec2 p = (vUv - 0.5) * 2.0;
      float d = length(p), t = uTime + vHow.y * 20.0, a = atan(p.y, p.x);
      float dark = smoothstep(0.27, 0.23, d), rim = smoothstep(0.09, 0.0, abs(d - 0.285)) * 1.7;
      float turn = a + 1.1 / max(d, 0.12) - t * 2.6;
      float arms = pow(noise(vec2(cos(turn) * 2.0 + 4.0, sin(turn) * 2.0 + d * 3.0)), 2.2);
      float fall = smoothstep(1.0, 0.3, d) * arms * 1.5 + pow(smoothstep(1.0, 0.25, d), 3.0) * 0.35;
      float lit = max(rim, fall) * (1.0 - dark) * vHow.x;
      vec3 c = mix(vec3(0.3, 0.05, 0.9), vec3(0.8, 0.45, 1), smoothstep(0.4, 1.6, lit));
      gl_FragColor = vec4(c * lit * 1.25, min(max(dark, pow(smoothstep(1.0, 0.3, d), 1.5) * 0.6) * vHow.x, 1.0));
    }`),

  stream: () => {
    const own = { uTint: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uHow: { value: new THREE.Vector2() } };
    return Object.assign(made('stream', /* glsl */ `
    attribute vec4 aWay; varying vec2 vUv; varying float vFar, vFaces;
    void main() {
      vUv = uv; vec4 at = modelViewMatrix * vec4(position, 1); vFar = -at.z; gl_Position = projectionMatrix * at;
      vFaces = aWay.w * smoothstep(0.03, 0.32, abs(dot(normalize((viewMatrix * vec4(aWay.xyz, 0)).xyz), normalize(at.xyz))));
    }`, /* glsl */ `
    uniform vec3 uTint, uCore; uniform vec2 uHow;
    varying vec2 vUv; varying float vFar, vFaces;
    float thread(float x, float y, float rate, float slip, float thin) {
      return max(0.0, 1.0 - abs(y - (noise(vec2(x * 5.0 + slip, floor(uTime * rate) * 3.7)) * 1.1 - 0.05)) * thin);
    }
    void main() {
      float x = vUv.x, y = vUv.y, t = uTime;
      float n = fbm(vec2(y * 3.1 + x * 0.7, x * 1.3 - t * 2.7)), n2 = fbm(vec2(y * 7.3 - x * 1.1 + 9.0, x * 2.6 - t * 4.9));
      float ends = smoothstep(0.0, 0.14, y + (n2 - 0.5) * 0.12) * smoothstep(1.0, 0.86, y + (n - 0.5) * 0.2 + x * 0.1);
      float torn = 1.02 - x * 1.3 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.95 * (x + 0.25);
      float rim = smoothstep(0.0, 0.07, x) * smoothstep(1.0, 0.8, x) * ends * uHow.x * vFaces * smoothstep(0.35, 1.4, vFar);
      if (IS(uHow.y, 0.0)) {
        float a = smoothstep(0.05, 0.5, torn) * rim, heat = clamp((torn * 0.95 - x * 0.3) * ends, 0.0, 1.0);
        vec3 body = mix(uTint * vec3(0.85, 0.42, 0.5), uTint * 1.25, smoothstep(0.05, 0.4, heat));
        vec3 c = mix(body, vec3(1.5, 0.78, 0.16), smoothstep(0.42, 0.95, heat));
        gl_FragColor = vec4(c * a * (heat * 0.55 + 0.72), a * 0.78);
      } else if (IS(uHow.y, 3.0)) {
        float a = smoothstep(0.1, 0.6, torn) * rim, edge = a * (1.0 - smoothstep(0.35, 0.85, torn));
        gl_FragColor = vec4(uTint * (edge * 1.5 + a * 0.1), a * 0.72);
      } else {
        float l = IS(uHow.y, 1.0) ? smoothstep(0.15, 1.2, torn) * 0.55 + pow(noise(vec2(y * 21.0, x * 11.0 - t * 5.0)), 7.0) * (1.0 - x) * 3.0
          : (pow(max(1.0 - x, 0.0), 2.6) * 0.4 + thread(x, y, 19.0, 0.0, 16.0) * 1.5 + thread(x, y, 27.0, 4.0, 20.0)) * (1.0 - x * 0.6);
        l *= rim;
        gl_FragColor = vec4(mix(uTint, uCore, smoothstep(0.5, 1.3, l)) * l * 1.35, min(l * 0.12, 0.5));
      }
    }`, own), own);
  },
  blade: () => {
    const own = { uTint: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uHow: { value: new THREE.Vector2() } };
    return Object.assign(made('blade', /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1); }`, /* glsl */ `
    uniform vec3 uTint, uCore; uniform vec2 uHow;
    varying vec2 vUv;
    void main() {
      float x = (vUv.x - 0.5) * 2.0, y = vUv.y, a = abs(x), t = uTime, l;
      if (IS(uHow.y, 0.0)) {
        float tongue = fbm(vec2(x * 1.4, y * 3.2 - t * 2.6)) * 0.62 + fbm(vec2(x * 3.0 + 5.0, y * 7.0 - t * 4.3)) * 0.45;
        l = smoothstep(0.0, 0.5, tongue + 0.36 - a * 1.05 - y * y * y * 0.5);
      } else if (IS(uHow.y, 1.0)) {
        l = smoothstep(1.0, 0.1, a + noise(vec2(x * 6.0, y * 15.0)) * 0.5) * 0.75 + pow(noise(vec2(x * 9.0, y * 22.0 + t * 0.3)), 6.0) * 2.0;
      } else if (IS(uHow.y, 2.0)) {
        float one = max(0.0, 1.0 - abs(x - (noise(vec2(y * 7.0, floor(t * 17.0) * 3.7)) - 0.5) * 1.5) * 7.0);
        float two = max(0.0, 1.0 - abs(x - (noise(vec2(y * 11.0 + 4.0, floor(t * 23.0) * 1.9)) - 0.5) * 1.8) * 9.0);
        l = pow(max(1.0 - a, 0.0), 2.4) * 0.55 + one * 1.5 + two;
      } else l = pow(max(1.0 - a, 0.0), 1.6) * (noise(vec2(x * 2.0 + y * 5.0, y * 4.0 - t * 1.7)) * 1.1 + 0.25);
      l *= smoothstep(0.0, 0.1, y) * smoothstep(1.0, 0.8, y) * uHow.x;
      gl_FragColor = vec4(mix(uTint, uCore, smoothstep(0.55, 1.4, l)) * l * 1.35, min(l * (IS(uHow.y, 0.0) ? 0.45 : 0.08), 0.7));
    }`, own), own);
  },
};
