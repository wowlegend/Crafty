import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard, Fn, If, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, fract, length, max, min, mix, modelViewMatrix, normalize,
  positionGeometry, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { PREMULTIPLIED } from './hazardMarkMaterial.ts';
import { billows } from './dustMaterial.ts';
import type { DustMaterial } from './dustMaterial.ts';
import { grain, SPAN } from './grain.ts';
import { sight } from './seeThroughNode.ts';

// A fight's dust for three's WebGPURenderer: render/dustMaterial.ts's GLSL written again as nodes, term for term. Only the WebGPU path imports it.

export function createDustNodeMaterial(): DustMaterial {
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
  material.name = 'fight dust (node)';
  return Object.assign(material, { uniforms: { uTime, uTo, uKey, uSky, uGround } }) as unknown as DustMaterial;
}
