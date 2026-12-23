import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, uniform, varying, vec2, vec3, vec4, float, floor, fract, sin, dot, cross, abs, exp, clamp, min, max, pow, mix, step,
  smoothstep, length, normalize, positionLocal, cameraPosition,
} from 'three/tsl';
import * as THREE from 'three';
import { CLOUD_PARAMS } from './cloudField.js';
import { cfNoiseNode, cloudNoiseNode, cloudPlaneNode } from './landNodes.js';
import { MOON_NOON } from './keyLight.js';
import { BLOOD_MOON } from './skyDome.js';

// The sky dome's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so render/skyDome.js's GLSL is
// written here again as nodes, term for term: the three-stop gradient, the sun's glow and disc, the twilight stars and
// the moon, the blood moon, and the clouds of the shared field along the view ray. Only the WebGPU path imports this module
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
    uBlood: uniform(0),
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
      const moonUp = smoothstep(-0.03, 0.03, moonDir.y).mul(min(u.uBlood.mul(4), 1).oneMinus());
      const md = max(dot(dir, moonDir), 0);
      const disc = smoothstep(0.9982, 0.9991, md);
      col.assign(mix(col, vec3(0.88, 0.92, 1), disc.mul(u.uStar).mul(moonUp)));
      col.addAssign(vec3(0.6, 0.66, 0.9).mul(pow(md, 26)).mul(0.4).mul(u.uStar).mul(moonUp));
    });
    // The blood moon in its place.
    const moonClear = float(0).toVar();
    const moonLit = float(0).toVar();
    If(u.uBlood.greaterThan(0.001), () => {
      const hot = vec3(...BLOOD_MOON.hot);
      const m = normalize(u.uMoonDir);
      const near = max(dot(dir, m), 0).toVar();
      const side = dot(normalize(dir.xz.add(1e-5)), normalize(m.xz)).mul(0.5).add(0.5);
      const risen = smoothstep(-0.12, 0.06, m.y);
      col.addAssign(vec3(...BLOOD_MOON.ember).mul(exp(abs(h).mul(-8)).mul(pow(side, 3)).mul(u.uBlood)));
      moonLit.assign(pow(near, 12).mul(risen).mul(u.uBlood));
      col.addAssign(vec3(...BLOOD_MOON.halo).mul(moonLit.mul(0.3).add(pow(near, 80).mul(0.55).mul(risen).mul(u.uBlood))));
      const right = normalize(cross(m, vec3(0, 1, 0)));
      const p = vec2(dot(dir, right), dot(dir, cross(right, m))).div(BLOOD_MOON.sinR).toVar();
      const r = length(p).toVar();
      const facing = step(0.5, near);
      const disc = float(1).sub(smoothstep(0.985, 1.012, r)).mul(facing).mul(smoothstep(-0.03, 0, h)).mul(smoothstep(0, 0.45, u.uBlood));
      const slope = clamp(dot(p, vec2(-0.55, 0.83)).mul(0.5).add(0.5), 0, 1).toVar();
      const face = mix(vec3(...BLOOD_MOON.deep), hot, slope.mul(slope)).toVar();
      const q = p.mul(1.25).add(vec2(cfNoiseNode(p.mul(2.2).add(3.1)), cfNoiseNode(p.mul(2.2).add(19.4))).mul(0.7));
      const sea = smoothstep(0.44, 0.6, cloudNoiseNode(q.mul(1.35).add(vec2(15.5, 12.5))).add(p.y.mul(0.1)));
      const crater = length(p.sub(vec2(0.16, -0.6)));
      face.mulAssign(mix(vec3(1), vec3(...BLOOD_MOON.sea), sea).mul(cloudNoiseNode(p.mul(6).add(3)).mul(0.52).add(0.74)));
      face.addAssign(hot.mul(smoothstep(0.86, 1, r).mul(slope).mul(0.5).add(exp(crater.mul(crater).mul(-45)).mul(0.35))));
      col.assign(mix(col, face, disc));
      moonClear.assign(float(1).sub(smoothstep(0.9, 1.9, r)).mul(facing).mul(u.uBlood));
    });
    // Clouds last, so a cloud covers the sun and the stars behind it: the shared field along the view ray.
    const cloudUp = smoothstep(0.02, 0.22, h);
    const cloudN = cloudNoiseNode(cloudPlaneNode(cameraPosition, dir, u.uTime));
    const cloudD = smoothstep(CF_LO, CF_HI, cloudN);
    const cloudCore = smoothstep(CF_HI, float(CF_HI + 0.14), cloudN);
    const cloudCol = mix(u.uCloudTint, u.uCloudTint.mul(0.84), cloudCore).add(vec3(...BLOOD_MOON.halo).mul(moonLit.mul(0.35)));
    const cloudOver = cloudD.mul(cloudUp).mul(0.92).mul(u.uCloudCover).mul(moonClear.mul(-BLOOD_MOON.clear).add(1));
    col.assign(mix(col, cloudCol, cloudOver));
    return vec4(col, 1);
  });

  const material = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
  material.colorNode = sky();
  material.uniforms = u;
  material.name = 'sky dome (node)';
  return material;
}
