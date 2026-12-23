import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Fn, If, Discard, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp, float, floor, fract, length, max, min, mix,
  modelViewMatrix, positionGeometry, positionLocal, pow, select, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { PREMULTIPLIED } from './hazardMarkMaterial.ts';
import type { HazardMaterial } from './hazardMarkMaterial.ts';
import { rough } from './hazardMarkNodeMaterial.ts';
import type { PuffUniforms } from './hazardPuffMaterial.ts';

// The hazards' fire, smoke and dust for three's WebGPURenderer: render/hazardPuffMaterial.ts's GLSL written again as nodes,
// term for term. Only the WebGPU path imports this module (render/webgpuRenderer.js).

/** Leaves the instanced mesh's matrices alone, as the GLSL did: each puff's own attributes carry its place, and a matrix
 *  nothing reads would only cost vertex buffers, of which WebGPU grants eight. */
class PuffNodeMaterial extends MeshBasicNodeMaterial {
  override setupPosition() {
    return positionLocal;
  }
}

const blaze = Fn(([heat]: [Node<'float'>]) => {
  const c = mix(vec3(0.7, 0.03, 0.004), vec3(1, 0.17, 0.018), smoothstep(0.08, 0.45, heat));
  return mix(c, vec3(1, 0.6, 0.16), smoothstep(0.5, 0.95, heat)).mul(heat.mul(1.2).add(0.9));
});

/** The puffs' node material, the twin of the classic ShaderMaterial, its uniforms under the same names. */
export function createHazardPuffNodeMaterial(): HazardMaterial<PuffUniforms> {
  const uTime = uniform(0);
  const uLight = uniform(new THREE.Vector3(1, 1, 1));
  const aFrom = attribute('aFrom', 'vec4');
  const aMove = attribute('aMove', 'vec4');
  const aLook = attribute('aLook', 'vec4');
  const aTone = attribute('aTone', 'vec4');

  const t = uTime.sub(aFrom.w);
  const life = aTone.w;
  const k = clamp(t.div(max(life, 0.001)), 0, 1);
  const what = floor(aLook.x);
  const seed = aLook.y;
  const vAt = varying(uv().mul(2).sub(1), 'vAt');
  const vLook = varying(vec4(what, fract(aLook.x).div(0.9), seed, k), 'vLook');
  const vTone = varying(vec4(aTone.xyz, t), 'vTone');

  const clip = Fn(() => {
    const drag = select(what.lessThan(0.5), float(2.6), select(what.greaterThan(3.5), float(0.7), select(what.greaterThan(2.5), float(2.2), float(0))));
    const way = select(drag.greaterThan(0), float(1).sub(exp(drag.negate().mul(t))).div(max(drag, 0.001)), t);
    const at = aFrom.xyz.add(aMove.xyz.mul(way)).add(vec3(0, aMove.w.mul(t).mul(t).mul(0.5), 0));
    const size = mix(aLook.z, aLook.w, float(1).sub(float(1).sub(k).mul(float(1).sub(k))));
    const mv = modelViewMatrix.mul(vec4(at, 1)).xyz.toVar();
    const turn = seed.mul(6.283).add(k.mul(seed.sub(0.5)).mul(1.6));
    const p = positionGeometry;
    If(what.greaterThan(0.5).and(what.lessThan(1.5)), () => {
      const alive = smoothstep(0, 0.3, t).mul(float(1).sub(smoothstep(life.sub(0.7), life, t)));
      const leap = sin(t.mul(11).add(seed.mul(40))).mul(0.16).add(sin(t.mul(17).add(seed.mul(90))).mul(0.1)).add(1);
      mv.addAssign(vec3(p.x.mul(aLook.z).mul(0.8), 0, 0).add(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(p.y.add(0.5).mul(aLook.z).mul(alive).mul(leap))));
    }).Else(() => {
      mv.addAssign(vec3(p.x.mul(cos(turn)).sub(p.y.mul(sin(turn))), p.x.mul(sin(turn)).add(p.y.mul(cos(turn))), 0).mul(size));
    });
    mv.mulAssign(float(1).sub(min(0.4, size.mul(0.4).div(max(0.5, length(mv))))));
    return select(t.greaterThanEqual(0).and(t.lessThan(life)), cameraProjectionMatrix.mul(vec4(mv, 1)), vec4(0, 0, -99999, 1));
  })();

  const material = new PuffNodeMaterial(PREMULTIPLIED);
  material.vertexNode = clip;
  material.colorNode = Fn(() => {
    const kind = vLook.x;
    const kk = vLook.w;
    const age = vTone.w;
    const tongue = kind.greaterThan(0.5).and(kind.lessThan(1.5));
    const swirl = select(tongue, vec2(vAt.x.mul(1.5), vAt.y.mul(1.1).sub(age.mul(2.4))),
      vAt.mul(1.7).add(vec2(0, age.negate().mul(select(kind.lessThan(0.5), float(0.4), float(1.6))))));
    const n = rough(swirl.add(vLook.z.mul(37))).toVar();
    const d = length(vAt).toVar();
    const color = vec3(0).toVar();
    const a = float(0).toVar();
    const cover = float(1).toVar();
    If(kind.lessThan(0.5), () => {
      a.assign(float(1).sub(smoothstep(0.2, 0.95, d.add(n.sub(0.5).mul(0.9)))).mul(vLook.y).mul(smoothstep(0, 0.05, kk)).mul(float(1).sub(kk.mul(kk))).mul(float(1).sub(kk.mul(0.6))));
      color.assign(vTone.xyz.mul(uLight).mul(n.mul(0.7).add(0.62)));
    }).ElseIf(kind.lessThan(1.5), () => {
      const y = vAt.y.mul(0.5).add(0.5);
      const x = abs(vAt.x.add(n.sub(0.5).mul(1.1).mul(y)));
      const wide = pow(max(float(1).sub(y), 0), 0.75).mul(0.78).mul(smoothstep(-0.08, 0.2, y));
      const heat = float(1).sub(smoothstep(0.2, 1, x.div(max(wide, 0.001)))).mul(float(1).sub(y.mul(0.62))).mul(n.mul(0.75).add(0.55)).mul(smoothstep(0, 0.16, y)).toVar();
      a.assign(smoothstep(0.04, 0.34, heat));
      color.assign(blaze(heat));
      cover.assign(0.5);
    }).ElseIf(kind.lessThan(2.5), () => {
      const heat = float(1).sub(smoothstep(0.05, 0.95, d.add(n.sub(0.5).mul(0.55)))).toVar();
      a.assign(smoothstep(0.02, 0.3, heat));
      color.assign(blaze(heat.mul(1.05)).mul(1.25));
      cover.assign(0.75);
    }).ElseIf(kind.lessThan(3.5), () => {
      const body = float(1).sub(smoothstep(0.15, 0.95, d.add(n.sub(0.5).mul(0.9)))).toVar();
      const heat = body.mul(float(1).sub(kk)).mul(n.mul(0.6).add(0.6)).toVar();
      a.assign(smoothstep(0.02, 0.3, body).mul(float(1).sub(kk.mul(kk))));
      color.assign(mix(vec3(0.05, 0.04, 0.038).mul(uLight.add(0.12)), blaze(heat), smoothstep(0.06, 0.24, heat)));
      cover.assign(kk.mul(0.5).add(0.4));
    }).Else(() => {
      const spot = max(0, float(1).sub(d));
      a.assign(spot.mul(spot).mul(float(1).sub(kk)));
      color.assign(vTone.xyz.mul(3));
      cover.assign(0.2);
    });
    If(a.lessThan(0.004), () => { Discard(); });
    return vec4(color.mul(a), cover.mul(a));
  })();
  material.name = 'hazard fire and dust (node)';
  return Object.assign(material, { uniforms: { uTime, uLight } });
}
