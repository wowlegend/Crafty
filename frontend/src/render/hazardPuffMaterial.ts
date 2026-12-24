import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Fn, If, Discard, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp, float, floor, fract, length, max, min, mix,
  modelViewMatrix, positionGeometry, positionLocal, pow, select, sin, smoothstep, texture, uniform, uv, varying, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { PREMULTIPLIED, rough } from './hazardMarkMaterial.ts';
import type { HazardMaterial } from './hazardMarkMaterial.ts';
import { grain, SPAN } from './grain.ts';
import { sight } from './seeThroughNode.ts';

// Fire, smoke and dust of the monsters' hazards (systems/MobHazardSystem.tsx): one instanced quad a puff, in one draw. A
// puff is written once, when it is born, and flies by itself after that: its place, its size and its fading are all read
// off the hazards' clock, which is the world's, so a hitstop holds the flames with everything else.

/** What a puff is, the whole part of aLook.x; the part behind the point is how thick a puff of dust or smoke is, 0..0.9. */
export const PUFF = Object.freeze({ matter: 0, tongue: 1, ball: 2, burst: 3, ember: 4 });

/** What the system writes each frame: the hazards' clock, and what falls on dust and smoke. */
export interface PuffUniforms {
  uTime: { value: number };
  uLight: { value: THREE.Vector3 };
}

/** Leaves the instanced mesh's matrices alone: each puff's own attributes carry its place, and a matrix
 *  nothing reads would only cost vertex buffers, of which WebGPU grants eight. */
class PuffNodeMaterial extends MeshBasicNodeMaterial {
  override setupPosition() {
    return positionLocal;
  }
}

/** Its own level is named, so a branch may ask for it. */
const fbm = (p: Node<'vec2'>) => texture(grain(), p.div(SPAN)).level(0).g;
const blaze = Fn(([heat]: [Node<'float'>]) => {
  const c = mix(vec3(0.7, 0.03, 0.004), vec3(1, 0.17, 0.018), smoothstep(0.08, 0.45, heat));
  return mix(c, vec3(1, 0.6, 0.16), smoothstep(0.5, 0.95, heat)).mul(heat.mul(1.2).add(0.9));
});

/** The puffs' material. */
export function makeHazardPuffMaterial(): HazardMaterial<PuffUniforms> {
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

  const drag = select(what.lessThan(0.5), float(2.6), select(what.greaterThan(3.5), float(0.7), select(what.greaterThan(2.5), float(2.2), float(0))));
  const way = select(drag.greaterThan(0), float(1).sub(exp(drag.negate().mul(t))).div(max(drag, 0.001)), t);
  const at = aFrom.xyz.add(aMove.xyz.mul(way)).add(vec3(0, aMove.w.mul(t).mul(t).mul(0.5), 0));
  const middle = modelViewMatrix.mul(vec4(at, 1)).xyz;
  const born = mix(aLook.z, aLook.w, float(1).sub(float(1).sub(k).mul(float(1).sub(k))));
  const vClear = varying(smoothstep(0.4, sight.w.mul(1.4).add(1.2), length(middle)), 'vClear');
  // Where this corner stands from the hero's middle, brought to the hero's own distance; z, how far it is drawn before them.
  const vHero = varyingProperty('vec3', 'vHero');
  const clip = Fn(() => {
    const size = born;
    const mv = middle.toVar();
    const turn = seed.mul(6.283).add(k.mul(seed.sub(0.5)).mul(1.6));
    const p = positionGeometry;
    If(what.greaterThan(0.5).and(what.lessThan(1.5)), () => {
      const alive = smoothstep(0, 0.3, t).mul(float(1).sub(smoothstep(life.sub(0.7), life, t)));
      const leap = sin(t.mul(11).add(seed.mul(40))).mul(0.16).add(sin(t.mul(17).add(seed.mul(90))).mul(0.1)).add(1);
      mv.addAssign(vec3(p.x.mul(aLook.z), 0, 0).add(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(p.y.add(0.5).mul(aLook.z).mul(alive).mul(leap))));
    }).Else(() => {
      mv.addAssign(vec3(p.x.mul(cos(turn)).sub(p.y.mul(sin(turn))), p.x.mul(sin(turn)).add(p.y.mul(cos(turn))), 0).mul(size));
    });
    const before = float(1).sub(smoothstep(0, 0.5, length(middle).sub(size.mul(0.4)).sub(length(sight.xyz))));
    vHero.assign(vec3(mv.xy.mul(sight.z.div(min(mv.z, -0.05))).sub(sight.xy), before));
    mv.mulAssign(float(1).sub(min(0.4, size.mul(0.4).div(max(0.5, length(mv))))));
    return select(t.greaterThanEqual(0).and(t.lessThan(life)), cameraProjectionMatrix.mul(vec4(mv, 1)), vec4(0, 0, -99999, 1));
  })();

  const material = new PuffNodeMaterial(PREMULTIPLIED);
  material.vertexNode = clip;
  material.colorNode = Fn(() => {
    const kind = vLook.x;
    const kk = vLook.w;
    const age = vTone.w;
    const swirl = vAt.mul(1.7).add(vec2(0, age.negate().mul(select(kind.lessThan(0.5), float(0.4), float(1.6)))));
    const n = rough(swirl.add(vLook.z.mul(37))).toVar();
    const d = length(vAt).toVar();
    const color = vec3(0).toVar();
    const a = float(0).toVar();
    const cover = float(1).toVar();
    If(kind.lessThan(0.5), () => {
      a.assign(float(1).sub(smoothstep(0.2, 0.95, d.add(n.sub(0.5).mul(0.9)))).mul(vLook.y).mul(smoothstep(0, 0.05, kk)).mul(float(1).sub(kk.mul(kk))).mul(float(1).sub(kk.mul(0.6))));
      color.assign(vTone.xyz.mul(uLight).mul(n.mul(0.7).add(0.62)));
    }).ElseIf(kind.lessThan(1.5), () => {
      const y = vAt.y.mul(0.5).add(0.5), x = vAt.x, s = age.add(vLook.z.mul(37));
      const bend = fbm(vec2(x.mul(1.7).add(vLook.z.mul(17)), y.mul(1.9).sub(s.mul(1.9)))).sub(0.5).mul(y.mul(1.5).add(0.15));
      const wide = pow(max(float(1).sub(y), 0), 0.75).mul(0.86).mul(smoothstep(0, 0.2, y).mul(0.45).add(0.55));
      const torn = float(1).sub(abs(x.add(bend)).div(max(wide, 0.02)))
        .add(fbm(vec2(x.mul(3.6).sub(vLook.z.mul(9)), y.mul(3.4).sub(s.mul(3.1)))).sub(0.55).mul(1.1)).sub(y.mul(0.55)).toVar();
      const heat = clamp(torn.mul(1.35).sub(y.mul(0.35)), 0, 1).toVar();
      a.assign(smoothstep(0, 0.34, torn).mul(smoothstep(0, 0.18, y)).mul(float(1).sub(smoothstep(0.72, 1, y))));
      color.assign(mix(mix(vec3(0.77, 0.079, 0.01), vec3(1.13, 0.234, 0.025), smoothstep(0.05, 0.4, heat)), vec3(1.5, 0.78, 0.16), smoothstep(0.42, 0.95, heat)).mul(heat.mul(0.55).add(0.72)));
      cover.assign(0.82);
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
    const over = float(1).sub(smoothstep(0.42, 1, length(vec2(vHero.x, max(abs(vHero.y).sub(0.6), 0)))));
    a.mulAssign(vClear.mul(float(1).sub(sight.w.mul(0.88).mul(vHero.z).mul(over)))); // fire burns round the hero, never over them
    If(a.lessThan(0.004), () => { Discard(); });
    return vec4(color.mul(a), cover.mul(a));
  })();
  material.name = 'hazard fire and dust';
  return Object.assign(material, { uniforms: { uTime, uLight } });
}
