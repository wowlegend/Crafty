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
import { skyFrameRef } from './mood.js';
import { sight } from './seeThroughNode.ts';
import { eyeLight } from '../world/caves/eyeLight.ts';

// Fire, smoke and dust of the monsters' hazards (systems/MobHazardSystem.tsx) and of the Shadow Dragon (dragon/Fire.tsx): one instanced quad a puff, in one draw. A
// puff is written once, when it is born, and flies by itself after that: its place, its size and its fading are all read
// off the hazards' clock, which is the world's, so a hitstop holds the flames with everything else.

/** What a puff is, the whole part of aLook.x; the part behind the point is how thick a puff of dust or smoke is, 0..0.9. A jet is a lick of flame drawn
 *  out along its own way, as out of a mouth: fire where its tone is red alone, and else the light of that tone. */
export const PUFF = Object.freeze({ matter: 0, tongue: 1, ball: 2, burst: 3, ember: 4, jet: 5 });

/** What the system writes each frame: the hazards' clock, and what falls on dust and smoke. */
interface PuffUniforms {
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

/** What a puff is drawn from, `n` of them. */
export function puffSheet(n: number) {
  const numbers = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4) as THREE.InstancedBufferAttribute & { array: Float32Array };
  const sheet = new THREE.PlaneGeometry(1, 1), attr = { aFrom: numbers(), aMove: numbers(), aLook: numbers(), aTone: numbers() };
  for (const [name, a] of Object.entries(attr)) sheet.setAttribute(name, a);
  return { sheet, attr };
}
/** Puff `i`: what it is, where it starts, its speed and what pulls it, its size at both ends, its colour, its life in seconds and when it was born. */
export function writePuffAt(
  { aFrom, aMove, aLook, aTone }: ReturnType<typeof puffSheet>['attr'], i: number, what: number, roll: number, x: number, y: number, z: number, vx: number, vy: number, vz: number,
  pull: number, from: number, to: number, r: number, g: number, b: number, life: number, born: number,
) {
  const o = i * 4;
  aFrom.array[o] = x; aFrom.array[o + 1] = y; aFrom.array[o + 2] = z; aFrom.array[o + 3] = born;
  aMove.array[o] = vx; aMove.array[o + 1] = vy; aMove.array[o + 2] = vz; aMove.array[o + 3] = pull;
  aLook.array[o] = what; aLook.array[o + 1] = roll * 0.999; aLook.array[o + 2] = from; aLook.array[o + 3] = to;
  aTone.array[o] = r; aTone.array[o + 1] = g; aTone.array[o + 2] = b; aTone.array[o + 3] = life;
}
/** Dust or smoke of thickness `k`, 0..1. */
export const thick = (k: number) => PUFF.matter + k * 0.9;
/** What falls on a puff of dust: the sky's light and the key's, as a matte thing turned every way takes them. */
export function lightOnPuffs(out: THREE.Vector3) {
  const f = skyFrameRef.current, key = f.keyIntensity * 0.55;
  out.set(
    f.ambient.r * f.ambientIntensity + f.hemiSky.r * f.hemiIntensity * 0.7 + f.keyColor.r * key,
    f.ambient.g * f.ambientIntensity + f.hemiSky.g * f.hemiIntensity * 0.7 + f.keyColor.g * key,
    f.ambient.b * f.ambientIntensity + f.hemiSky.b * f.hemiIntensity * 0.7 + f.keyColor.b * key,
  ).multiplyScalar(eyeLight.open / Math.PI);
}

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

  const drag = select(what.lessThan(0.5), float(2.6), select(what.greaterThan(4.5), float(1.4), select(what.greaterThan(3.5), float(0.7), select(what.greaterThan(2.5), float(2.2), float(0)))));
  const way = select(drag.greaterThan(0), float(1).sub(exp(drag.negate().mul(t))).div(max(drag, 0.001)), t);
  const at = aFrom.xyz.add(aMove.xyz.mul(way)).add(vec3(0, aMove.w.mul(t).mul(t).mul(0.5), 0));
  const middle = modelViewMatrix.mul(vec4(at, 1)).xyz;
  const born = mix(aLook.z, aLook.w, float(1).sub(float(1).sub(k).mul(float(1).sub(k))));
  // A jet upon the lens is a screen of one colour, and the dearest thing a slow card can be asked for: it thins out from further off.
  const vClear = varying(smoothstep(0.4, select(what.greaterThan(4.5), float(4.4), sight.w.mul(1.4).add(1.2)), length(middle)), 'vClear');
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
    }).ElseIf(what.greaterThan(4.5), () => {
      const on = cameraViewMatrix.mul(vec4(aMove.xyz.mul(exp(t.mul(-1.4))).add(vec3(0, aMove.w.mul(t), 0)), 0)).xy.toVar(), fast = length(on).toVar();
      const dir = select(fast.greaterThan(0.4), on.div(max(fast, 0.001)), vec2(sin(turn), cos(turn))).toVar();
      mv.addAssign(vec3(vec2(dir.y, dir.x.negate()).mul(p.x).add(dir.mul(p.y).mul(min(fast.mul(0.055), 1.5).add(1))), 0).mul(size));
    }).ElseIf(what.greaterThan(3.5), () => {
      // An ember is a dot where it hangs, and a thin stroke along its way while it flies.
      const on = cameraViewMatrix.mul(vec4(aMove.xyz.mul(exp(t.mul(-0.7))).add(vec3(0, aMove.w.mul(t), 0)), 0)).xy.toVar(), fast = length(on).toVar();
      const dir = select(fast.greaterThan(0.2), on.div(max(fast, 0.001)), vec2(0, 1)).toVar(), flies = smoothstep(0.6, 3, fast);
      mv.addAssign(vec3(vec2(dir.y, dir.x.negate()).mul(p.x).mul(size).mul(mix(float(0.62), float(0.3), flies)).add(dir.mul(p.y).mul(size.mul(0.62).add(min(fast.mul(0.085), 0.5).mul(flies)))), 0));
    }).Else(() => {
      mv.addAssign(vec3(p.x.mul(cos(turn)).sub(p.y.mul(sin(turn))), p.x.mul(sin(turn)).add(p.y.mul(cos(turn))), 0).mul(size));
    });
    const before = float(1).sub(smoothstep(0, 0.5, length(middle).sub(size.mul(0.4)).sub(length(sight.xyz))));
    vHero.assign(vec3(mv.xy.mul(sight.z.div(min(mv.z, -0.05))).sub(sight.xy), before));
    mv.mulAssign(float(1).sub(min(0.4, size.mul(0.4).div(max(0.5, length(mv))))));
    return select(t.greaterThanEqual(0).and(t.lessThan(life)).and(vClear.greaterThan(0.02)), cameraProjectionMatrix.mul(vec4(mv, 1)), vec4(0, 0, -99999, 1));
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
    }).ElseIf(kind.greaterThan(4.5), () => {
      // Round and whole at its head, torn into strings behind it, and at the last a rag of smoke.
      const s = vLook.z.mul(37), back = vAt.y.mul(-0.5).add(0.5).toVar();
      const slow = fbm(vec2(vAt.x.mul(1.25).add(s), vAt.y.mul(0.85).add(age.mul(2.1)).sub(s))), fine = fbm(vec2(vAt.x.mul(3.3).sub(s), vAt.y.mul(1.7).add(age.mul(3.4)).add(s.mul(2))));
      const wide = vAt.x.add(slow.sub(0.5).mul(back.mul(1.5).add(0.35)));
      const body = float(1).sub(smoothstep(0.05, 0.98, length(vec2(wide.mul(back.mul(0.35).add(1.05)), vAt.y)).add(fine.sub(0.5).mul(back.mul(1.5).add(0.75))))).toVar();
      const heat = clamp(body.mul(1.15).mul(float(1).sub(kk.mul(0.75))).mul(fine.mul(0.9).add(0.5)), 0, 1).toVar();
      const out = float(1).sub(smoothstep(0.55, 1, kk));
      a.assign(smoothstep(0.02, 0.3, body).mul(out).mul(smoothstep(0, 0.06, kk).mul(0.5).add(0.5)).mul(smoothstep(0, 0.22, min(float(1).sub(abs(vAt.x)), float(1).sub(abs(vAt.y))))));
      const fire = blaze(heat).mul(0.8).add(vec3(0.5, 0.36, 0.16).mul(smoothstep(0.85, 1, heat)).mul(float(1).sub(kk))).toVar();
      const tinted = vTone.xyz.mul(heat.mul(heat).mul(2.1).add(0.16)).add(vec3(0.9).mul(smoothstep(0.6, 1, heat)).mul(float(1).sub(kk.mul(0.7))));
      // Its thin edge lets what burns behind it through: with an edge that hid it, a breath of two hundred was a coat of scales.
      const smoky = smoothstep(0.5, 0.85, kk).mul(float(1).sub(smoothstep(0.05, 0.3, heat))).toVar();
      color.assign(mix(select(vTone.y.add(vTone.z).greaterThan(0), tinted, fire).mul(heat.mul(0.62).add(0.38)), vec3(0.045, 0.036, 0.034).mul(uLight.add(0.12)), smoky));
      cover.assign(mix(heat.mul(0.72).add(0.06), float(0.7), smoky));
    }).Else(() => {
      const spot = max(0, float(1).sub(length(vec2(vAt.x.mul(float(1.7).sub(vAt.y.mul(0.7))), vAt.y)))).toVar(); // thinner behind than before
      a.assign(smoothstep(0, 0.5, spot).mul(float(1).sub(kk)));
      color.assign(mix(vTone.xyz.mul(2.4), vec3(3), smoothstep(0.5, 1, spot).mul(0.55).mul(float(1).sub(kk))));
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
