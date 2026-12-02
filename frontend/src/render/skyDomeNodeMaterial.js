import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, uniform, varying, vec2, vec3, vec4, float, floor, fract, sin, dot, max, pow, mix, step, smoothstep, length,
  normalize, positionLocal, cameraPosition,
} from 'three/tsl';
import * as THREE from 'three';
import { CLOUD_PARAMS } from './cloudField.js';
import { cloudNoiseNode, cloudPlaneNode } from './landNodes.js';
import { MOON_NOON } from './keyLight.js';

// The sky dome's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so render/skyDome.js's GLSL is
// written here again as nodes, term for term: the three-stop gradient, the sun's glow and disc, the twilight stars and
// the moon, and the clouds of the shared field along the view ray. Only the WebGPU path imports this module
// (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

const CF_LO = CLOUD_PARAMS.threshold - CLOUD_PARAMS.softness;
const CF_HI = CLOUD_PARAMS.threshold + CLOUD_PARAMS.softness;

// Deterministic per integer cell, so the same view direction draws the same stars every run.
const hash13 = (p) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));

/**
 * The sky dome's node material, the twin of skyDome.js's makeSkyDomeMaterial. Its uniforms are `material.uniforms`,
 * under the same names, as nodes whose `.value` Atmosphere.jsx writes every frame as it writes the classic ones.
 */
export function createSkyDomeNodeMaterial() {
  const u = {
    topColor: uniform(new THREE.Color('#2E4A7A')),
    midColor: uniform(new THREE.Color('#6FB7C9')),
    horizonColor: uniform(new THREE.Color('#FFD9A0')),
    sunColor: uniform(new THREE.Color('#FFE9B0')),
    sunDir: uniform(new THREE.Vector3(0.3, 0.6, 0.3)),
    uStar: uniform(0),
    uMoonDir: uniform(new THREE.Vector3(...MOON_NOON).normalize()),
    uTime: uniform(0),
    uCloudTint: uniform(new THREE.Color(1, 1, 1)),
    uCloudCover: uniform(1),
  };
  const vDir = varying(normalize(positionLocal), 'vDir');

  const sky = Fn(() => {
    const dir = normalize(vDir);
    const h = vDir.y;
    const col = mix(u.horizonColor, u.midColor, smoothstep(0, 0.22, h)).toVar();
    col.assign(mix(col, u.topColor, smoothstep(0.28, 0.85, h)));
    // The GLSL's reversed edges, smoothstep(0, -0.25, h), written the way WGSL defines: 1 - smoothstep(-0.25, 0, h).
    col.assign(mix(col, u.horizonColor, float(1).sub(smoothstep(-0.25, 0, h))));
    const s = max(dot(dir, normalize(u.sunDir)), 0);
    col.addAssign(u.sunColor.mul(pow(s, 9)).mul(0.45));
    col.addAssign(u.sunColor.mul(pow(s, 120)).mul(1.3));
    // Twilight stars and the moon, gated so day and boss frames skip them.
    If(u.uStar.greaterThan(0.001), () => {
      const up = smoothstep(0.05, 0.35, h);
      const sd = dir.mul(34);
      const cell = floor(sd);
      const f = fract(sd);
      const starOn = step(0.985, hash13(cell));
      const hb = hash13(cell.add(19.3));
      const jit = vec2(fract(hb.mul(7)), fract(hb.mul(13)));
      const d = length(f.xy.sub(0.5).sub(jit.sub(0.5).mul(0.6)));
      const star = starOn.mul(float(1).sub(smoothstep(0, 0.1, d))).mul(hb.mul(0.55).add(0.45));
      col.addAssign(vec3(0.85, 0.9, 1).mul(star).mul(up).mul(u.uStar).mul(2.2));
      const moonDir = normalize(u.uMoonDir);
      const moonUp = smoothstep(-0.03, 0.03, moonDir.y);
      const md = max(dot(dir, moonDir), 0);
      const disc = smoothstep(0.9982, 0.9991, md);
      col.assign(mix(col, vec3(0.88, 0.92, 1), disc.mul(u.uStar).mul(moonUp)));
      col.addAssign(vec3(0.6, 0.66, 0.9).mul(pow(md, 26)).mul(0.4).mul(u.uStar).mul(moonUp));
    });
    // Clouds last, so a cloud covers the sun and the stars behind it: the shared field along the view ray.
    const cloudUp = smoothstep(0.02, 0.22, h);
    const cloudN = cloudNoiseNode(cloudPlaneNode(cameraPosition, dir, u.uTime));
    const cloudD = smoothstep(CF_LO, CF_HI, cloudN);
    const cloudCore = smoothstep(CF_HI, float(CF_HI + 0.14), cloudN);
    const cloudCol = mix(u.uCloudTint, u.uCloudTint.mul(0.84), cloudCore);
    col.assign(mix(col, cloudCol, cloudD.mul(cloudUp).mul(0.92).mul(u.uCloudCover)));
    return vec4(col, 1);
  });

  const material = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
  material.fragmentNode = sky();
  material.uniforms = u;
  material.name = 'sky dome (node)';
  return material;
}
