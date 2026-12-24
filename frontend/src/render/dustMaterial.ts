import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard, Fn, If, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, fract, length, max, min, mix, modelViewMatrix, normalize,
  positionGeometry, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { PREMULTIPLIED } from './hazardMarkMaterial.ts';
import type { HazardMaterial } from './hazardMarkMaterial.ts';
import { grain, SPAN } from './grain.ts';
import { skyFrameRef } from './mood.ts';
import { sight } from './seeThroughNode.ts';
import { eyeLight, inTheDark } from '../world/caves/eyeLight.ts';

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

/** What the fight writes each frame: its own clock, and the light on the dust. */
export interface DustUniforms {
  uTime: { value: number };
  /** The way to the sun or the moon, world, and what falls from it; what falls from the open sky, and from the ground. */
  uTo: { value: THREE.Vector3 }; uKey: { value: THREE.Vector3 }; uSky: { value: THREE.Vector3 }; uGround: { value: THREE.Vector3 };
}
export type DustMaterial = HazardMaterial<DustUniforms>;

const PI = Math.PI;
/** The light of this moment onto dust. */
export function lightDust(u: DustUniforms) {
  const f = skyFrameRef.current, { ambient: a, hemiSky: s, hemiGround: g, keyColor: k } = f, { open } = eyeLight, i = f.ambientIntensity * open, h = f.hemiIntensity * open, key = (f.keyIntensity * open) / PI;
  u.uTo.value.fromArray(f.keyDir);
  u.uKey.value.set(k.r * key, k.g * key, k.b * key);
  u.uSky.value.set(a.r * i + s.r * h, a.g * i + s.g * h, a.b * i + s.b * h).multiplyScalar(1 / PI);
  u.uGround.value.set(a.r * i + g.r * h, a.g * i + g.g * h, a.b * i + g.b * h).multiplyScalar(1 / PI);
  // Under the ground what light there is comes off the walls (world/caves/light.ts): with the sky's alone it hung there as black smoke.
  const under = inTheDark();
  if (under > 0) { u.uSky.value.add(_wall.set(0.5, 0.33, 0.22).multiplyScalar(under)); u.uGround.value.add(_wall.set(0.3, 0.19, 0.12).multiplyScalar(under)); }
}
const _wall = new THREE.Vector3();

export function makeDustMaterial(): DustMaterial {
  const uTime = uniform(0), uTo = uniform(new THREE.Vector3(0, 1, 0)), uKey = uniform(new THREE.Vector3(1, 1, 1)), uSky = uniform(new THREE.Vector3(1, 1, 1)), uGround = uniform(new THREE.Vector3(1, 1, 1));
  const aFrom = attribute('aFrom', 'vec4'), aMove = attribute('aMove', 'vec4'), aLook = attribute('aLook', 'vec4'), aTone = attribute('aTone', 'vec4');
  const t = uTime.sub(aFrom.w), k = clamp(t.div(max(aLook.w, 0.001)), 0, 1), seed = aLook.x, young = float(1).sub(k);
  const gone = float(1).sub(exp(aMove.w.negate().mul(t)));
  const size = mix(aLook.y, abs(aLook.z), float(1).sub(young.mul(young).mul(young)));
  const at = aFrom.xyz.add(aMove.xyz.mul(gone.div(aMove.w))).add(vec3(0, select(aLook.z.lessThan(0), size.mul(0.42), float(0)).add(t.mul(t).mul(0.22)), 0));
  const middle = modelViewMatrix.mul(vec4(at, 1)).xyz;
  const side = modelViewMatrix.mul(vec4(aMove.xyz, 0)).x;
  const turn = fract(seed.mul(40)).sub(0.5).mul(select(aLook.z.lessThan(0), float(0.5), float(6.283))).sub(clamp(side.mul(0.12), -0.5, 0.5).mul(gone));
  const vAt = varying(uv().mul(2).sub(1), 'vAt');
  const vCell = varying(vec2(step(0.5, fract(seed.mul(13))), step(0.5, fract(seed.mul(29)))), 'vCell');
  const vLook = varying(vec4(cos(turn), sin(turn), k, seed), 'vLook');
  const far = max(length(sight.xyz), 0.001), along = dot(middle, sight.xyz).div(far);
  const clear = float(1).sub(sight.w.mul(0.8).mul(float(1).sub(smoothstep(far.sub(0.3), far.add(0.8), along))).mul(float(1).sub(smoothstep(0.8, 2.1, length(middle.sub(sight.xyz.mul(along.div(far))))))))
    .mul(smoothstep(0.4, sight.w.mul(1.2).add(1.2), length(middle)));
  const vTone = varying(vec4(aTone.xyz, aTone.w.mul(clear)), 'vTone');
  const clip = Fn(() => {
    const mv = middle.toVar(), p = positionGeometry, c = cos(turn), s = sin(turn);
    mv.addAssign(vec3(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)), 0).mul(2).mul(size));
    mv.mulAssign(float(1).sub(min(0.3, size.mul(0.5).div(max(0.5, length(mv))))));
    return select(t.greaterThanEqual(0).and(t.lessThan(aLook.w)), cameraProjectionMatrix.mul(vec4(mv, 1)), vec4(0, 0, -99999, 1));
  })();

  const material = new MeshBasicNodeMaterial(PREMULTIPLIED);
  material.vertexNode = clip;
  material.colorNode = Fn(() => {
    const b = texture(billows(), vAt.mul(0.49).add(0.5).add(vCell).mul(0.5)).toVar();
    const kk = vLook.z;
    const torn = texture(grain(), vAt.mul(float(2.2).sub(kk.mul(0.7))).add(vLook.w.mul(61)).div(SPAN)).level(0).g.toVar();
    const left = b.a.mul(torn.mul(0.9).add(0.55)).sub(kk.mul(kk).mul(1.15)).toVar();
    const a = smoothstep(0.04, kk.mul(0.3).add(0.62), left).mul(vTone.w).mul(smoothstep(0, 0.04, kk)).toVar();
    If(a.lessThan(0.004), () => { Discard(); });
    const f = b.rg.mul(2).sub(1).add(torn.sub(0.5).mul(0.5)).toVar();
    const n = normalize(vec3(f.x.mul(vLook.x).sub(f.y.mul(vLook.y)), f.x.mul(vLook.y).add(f.y.mul(vLook.x)), 0.75)).toVar();
    const to = normalize(cameraViewMatrix.mul(vec4(uTo, 0)).xyz).toVar(), up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const on = clamp(dot(n, to).mul(0.62).add(0.38), 0, 1), deep = b.b.mul(0.7).add(0.3);
    const through = max(0, to.z.negate()).mul(float(1).sub(left)).mul(0.7);
    const light = uKey.mul(on.mul(on).mul(1.25).mul(deep).add(through)).add(mix(uGround, uSky, dot(n, up).mul(0.5).add(0.5)).mul(deep));
    return vec4(vTone.xyz.mul(light).mul(1.3).mul(a), a);
  })();
  material.name = 'fight dust';
  return Object.assign(material, { uniforms: { uTime, uTo, uKey, uSky, uGround } }) as unknown as DustMaterial;
}
