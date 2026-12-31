import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, uniformArray, uv, vec2, vec3, vec4, float, int, sin, cos, fract, floor, dot, mix, max, abs, length, smoothstep, step, positionGeometry, positionLocal, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';
import type { Float, Vec2, Vec4 } from '../types/nodes.ts';

// What comes off a living weapon (BladeLife.tsx): flames, sparks, bolts, cold and mist, one quad each and one draw a weapon. Each is born on the
// blade where the blade was then, and stays behind in the world: a swing drags its fire after it.

/** How far back the blade's places are kept, and how far apart, seconds: the longest life is their product. */
export const PLACES = 26, APART = 0.04;
/** A thing's shape: `aKind`. */
export const KIND = { flame: 0, spark: 1, bolt: 2, mist: 3 } as const;

class PlacedByItself extends MeshBasicNodeMaterial {
  override setupPosition() { return positionLocal; }
}

const h2 = (p: Vec2) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const n2 = Fn(([p]: [Vec2]) => {
  const i = floor(p), f = fract(p), w = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(h2(i), h2(i.add(vec2(1, 0))), w.x), mix(h2(i.add(vec2(0, 1))), h2(i.add(vec2(1, 1))), w.x), w.y);
});

/** `swing`: how hard it is being swung, 0 to 1, which fans its fire. */
export function makeBladeLife() {
  const now = uniform(0), swing = uniform(0), scale = uniform(1), foot = uniform(0.1), point = uniform(0.8), view = uniform(new THREE.Matrix4());
  const places = Array.from({ length: PLACES }, () => new THREE.Matrix4());
  const at = uniformArray(places, 'mat4');
  const seed = attribute('aSeed', 'vec4'); // its own number, how long it lives, its shape, and how it holds: 0 it stays where it was born, 1 on the blade, 2 it is born only of a swing
  const move = attribute('aMove', 'vec4'); // how fast it rises, how far off the blade it is born, how large, how bright
  const hot = attribute('aHot', 'vec3'), cool = attribute('aCool', 'vec3');
  const kind = seed.z;
  const turn = now.div(seed.y).add(seed.x.mul(7.31)), cycle = floor(turn), a = fract(turn), age = a.mul(seed.y);
  const r = (n: number) => h2(vec2(seed.x.mul(91.7).add(n), cycle.mod(977)));
  const cling = step(0.5, seed.w).mul(float(1).sub(step(1.5, seed.w))), isTrail = step(1.5, seed.w);
  const born = vec4(r(1).sub(0.5).mul(move.y), mix(foot, point, r(2).pow(float(1).sub(isTrail.mul(0.45)))), r(3).sub(0.5).mul(move.y), 1);
  const isBolt = step(1.5, kind).mul(float(1).sub(step(2.5, kind))), isMist = step(2.5, kind), isSpark = step(0.5, kind).mul(float(1).sub(step(1.5, kind))), isFlame = float(1).sub(step(0.5, kind));
  const back = age.div(APART).mul(float(1).sub(isBolt)).mul(float(1).sub(cling.mul(0.8))), k = floor(back);
  const placed = (i: Float) => (at.element(int(i.min(PLACES - 1))) as unknown as { mul(v: Vec4): Vec4 }).mul(born).xyz;
  const later = placed(k), sooner = placed(k.add(1)), was = mix(later, sooner, fract(back));
  const quick = smoothstep(2.5, 7, length(later.sub(sooner)).div(APART)).mul(smoothstep(0, 0.25, swing)), shown = mix(float(1), quick, isTrail); // how fast this place of the blade went as it was born
  const sway = sin(age.mul(8).add(r(4).mul(20))).mul(0.035).mul(a).mul(isFlame.add(isMist));
  const spray = vec2(r(5).sub(0.5), r(6).sub(0.5)).mul(isSpark).mul(age).mul(0.7);
  const world = was.add(vec3(sway.add(spray.x), move.x.mul(scale).mul(age).mul(r(7).mul(0.5).add(0.75)), sway.mul(0.6).add(spray.y)));
  const grown = isFlame.mul(mix(float(0.65), float(1), smoothstep(0, 0.2, a)).mul(float(1).sub(a.mul(0.62))))
    .add(isMist.mul(a.mul(1.3).add(0.6))).add(isSpark.mul(sin(a.mul(Math.PI)))).add(isBolt);
  const size = move.z.mul(scale).mul(swing.mul(scale).mul(isFlame.add(isMist)).mul(0.8).add(1)).mul(grown).mul(r(8).mul(0.6).add(0.7)).mul(shown);
  const spin = r(9).mul(6.283).mul(isMist.add(isBolt)), c = cos(spin), s = sin(spin);
  const q = positionGeometry.xy.mul(vec2(1, isFlame.mul(0.7).add(1)));
  const corner = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(size);
  const eye = (view as unknown as { mul(v: Vec4): Vec4 }).mul(vec4(world, 1));
  const m = new PlacedByItself({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.vertexNode = cameraProjectionMatrix.mul(vec4(eye.xy.add(corner), eye.zw));
  const vKind = varying(vec4(isFlame, isSpark, isBolt, isMist), 'vLifeKind'), vOwn = varying(vec4(a, r(10), move.w, r(11)), 'vLifeOwn'), vHot = varying(hot, 'vLifeHot'), vCool = varying(cool, 'vLifeCool');
  const drawn = Fn(() => {
    const p = uv().sub(0.5).mul(2).toVar(), life = vOwn.x, own = vOwn.y.mul(53);
    const d = length(p).toVar();
    // Flame and mist: a soft body eaten away by noise that climbs through it, the flame's from its edge in as it ages.
    const eaten = n2(p.mul(1.7).add(vec2(own, own.mul(0.7).sub(life.mul(2.6))))).mul(0.65).add(n2(p.mul(3.9).add(vec2(own.mul(1.3), life.mul(-4.4)))).mul(0.35)).toVar();
    const heat = float(1).sub(d).add(eaten.sub(0.55).mul(1.5)).sub(life.mul(0.55)).toVar();
    const flame = smoothstep(0.02, 0.4, heat).mul(float(1).sub(smoothstep(0.8, 1, d)));
    const mist = max(float(1).sub(d), 0).mul(eaten).mul(smoothstep(0, 0.2, life)).mul(float(1).sub(life));
    // A spark: a point with four short rays.
    const rays = max(float(1).sub(abs(p.x.mul(p.y)).mul(60)), 0).mul(max(float(1).sub(d), 0).pow(2));
    const spark = float(1).sub(smoothstep(0.05, 0.3, d)).mul(2.2).add(rays.mul(0.9)).mul(float(1).sub(life.mul(0.5)));
    // A bolt: one crooked line, there for a blink of its life.
    const crook = n2(vec2(p.x.mul(3.2).add(own), own)).sub(0.5).mul(1.1).add(n2(vec2(p.x.mul(9).add(own), own.mul(2))).sub(0.5).mul(0.4)).mul(float(1).sub(p.x.mul(p.x)));
    const bolt = float(0.045).div(abs(p.y.sub(crook)).add(0.03)).mul(max(float(1).sub(abs(p.x)), 0)).mul(float(1).sub(smoothstep(0.5, 0.95, abs(p.y)))).mul(step(0.55, vOwn.w)).mul(float(1).sub(life));
    const lit = flame.mul(vKind.x).add(spark.mul(vKind.y)).add(bolt.mul(vKind.z)).add(mist.mul(vKind.w)).mul(vOwn.z).mul(swing.mul(0.35).add(1)).mul(scale.mul(0.6).add(0.4)).toVar();
    const colour = mix(vCool, vHot, smoothstep(0.1, 0.85, heat.mul(vKind.x.add(vKind.w)).add(spark.mul(vKind.y).mul(0.6)).add(bolt.mul(vKind.z).mul(0.7))));
    return vec4(colour.mul(lit), lit.min(1).mul(vKind.x.mul(0.75).add(vKind.w.mul(0.3))));
  })();
  m.colorNode = vec4(drawn.rgb, 1);
  m.opacityNode = drawn.a;
  m.name = 'blade life';
  return { material: m, now, swing, scale, foot, point, view, places };
}
