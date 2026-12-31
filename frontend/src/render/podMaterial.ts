// podMaterial.ts: how dolphins and orcas swim and leap, and the water they break (world/pods.ts, Pods.tsx). Each keeps its place in the pod along one wide round, comes up every so
// many metres and now and then leaps right out; its body bends along the way it takes. All of it is worked out from the clock, so nothing is written while they swim.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { attribute, cameraPosition, cos, cross, exp, float, floor, Fn, fract, length, max, mix, normalize, positionGeometry, positionPrevious, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { PODS, type PodName } from '../world/pods.ts';
import { CoverNodeMaterial, coverVaryings, eye, nightShare } from './coverNodes.ts';
import { swell, swellHeight, water, waterShape } from './waterNodes.ts';
import { looksBack, windTime, windTimeWas } from './windNode.ts';

/** Floats of one: its round's middle, width and turn; how far behind the first and beside it (metres), its dice, its size. */
export const POD_STRIDE = 8;

/** Seconds from one rise to the next for those who keep by a ship, and what they go by (ship/Escort.tsx): her middle and the way she goes, how she turns (radians a metre), how fast,
 *  which rise it is, and how many of them have come (0 to 1). */
export const LED_S = 2.5;
export const newLed = () => ({ at: new THREE.Vector4(0, 0, 0, -1), how: new THREE.Vector4(0, 8, 0, 0) });
export type Led = ReturnType<typeof newLed>;

/** The way of one of `name`: `at(d)` is where it is after `d` metres. By a ship (`led`) `d` is 0 now, and `iOwn` holds how far before her middle and beside her it keeps. */
function wayOf(name: PodName, led: Led | null = null) {
  const { long, mps, air, high, low, leaps } = PODS[name], by = led && { at: uniform(led.at), how: uniform(led.how) };
  const home = attribute<'vec4'>('iHome', 'vec4'), own = attribute<'vec4'>('iOwn', 'vec4'), dice = own.z;
  const stride = by ? by.how.y.mul(LED_S) : float(PODS[name].stride), period = by ? LED_S : PODS[name].stride / mps;
  /** The rises of its life: which one it is in, and how far. */
  const rises = (d: Float) => (by ? d.div(stride).add(by.how.z) : d.div(stride)).add(dice.mul(7.31));
  const high1 = (k: Float) => { const roll = fract(sin(k.mul(12.9898).add(dice.mul(78.233))).mul(43758.5453)); return { leaps: roll.lessThan(by ? 0.85 : leaps), roll }; };
  const flat = (d: Float) => {
    if (by) {
      const ahead = own.x.add(d), way = by.at.zw, side = vec2(way.y.negate(), way.x), apart = by.how.w.oneMinus().mul(2.2).add(1);
      return by.at.xy.add(way.mul(ahead)).add(side.mul(own.y.mul(apart).add(ahead.mul(ahead).mul(by.how.x).mul(0.5))));
    }
    const s = d.div(home.z), out = vec2(sin(s).add(sin(s.mul(2).add(home.w)).mul(0.2)), cos(s).add(cos(s.mul(2).add(home.w.mul(1.7))).mul(0.2)));
    const on = vec2(cos(s).add(cos(s.mul(2).add(home.w)).mul(0.4)), sin(s).add(sin(s.mul(2).add(home.w.mul(1.7))).mul(0.4)).negate());
    const ahead = on.div(max(length(on), 0.2));
    return home.xy.add(out.mul(home.z)).add(vec2(ahead.y.negate(), ahead.x).mul(own.y)); // beside its fellows
  };
  const tall = (d: Float) => {
    const r = rises(d), k = floor(r), u = fract(r), up = u.div(air), under = u.sub(air).div(1 - air);
    // One that doesn't leap rolls its back and fin out for a breath.
    return select(u.lessThan(air), up.mul(up.oneMinus()).mul(4).mul(select(high1(k).leaps, float(high), float(long * 0.075))), sin(under.mul(Math.PI)).mul(-low)).sub(by ? by.how.w.oneMinus().mul(5) : 0); // they come up from below
  };
  const at = (d: Float) => { const f = flat(d); return vec3(f.x, float(SEA_LEVEL).add(tall(d)), f.y); };
  const gone = (t: Float) => (by ? float(0) : t.mul(mps).sub(own.x));
  return { own, dice, rises, high1, flat, at, gone, long, stride, period, air, come: by ? by.how.w : float(1) };
}

const lit = (off: Float, seen: number) => smoothstep(seen * 0.86, seen, off).oneMinus();

/** The animals. */
export function createPodMaterial(name: PodName, led: Led | null = null, ledWas = led) {
  const { seen } = PODS[name];
  return new CoverNodeMaterial('pod', Fn((_: unknown, builder: NodeBuilder) => {
    const w = wayOf(name, led), paint = attribute<'vec4'>('color', 'vec4'), g = positionGeometry, size = w.own.w.mul(w.long);
    const swims = (t: Float, w: ReturnType<typeof wayOf>) => {
      const mid = w.gone(t).toVar(), d = mid.sub(g.z.mul(size)).toVar(), k = high1Of(w, mid);
      const here = w.at(d).toVar(), way = normalize(w.at(d.add(size.mul(0.22))).sub(w.at(d.sub(size.mul(0.22))))).toVar();
      const level = normalize(cross(way, vec3(0, 1, 0))).toVar(), top = cross(level, way);
      // Now and then a dolphin turns over in the air, once or twice about.
      const u = fract(w.rises(mid)).div(w.air).min(1), spin = name === 'dolphin' ? select(k.leaps.and(k.roll.lessThan(0.13)), smoothstep(0.05, 0.95, u).mul(Math.PI * 4), float(0)) : float(0), c = cos(spin), s = sin(spin);
      const right = level.mul(c).add(top.mul(s)).toVar(), up = top.mul(c).sub(level.mul(s)).toVar();
      // The tail beats up and down.
      const beat = sin(t.mul(name === 'orca' ? 4.2 : 9).add(w.dice.mul(40)).sub(g.z.mul(4))).mul(smoothstep(-0.2, 0.5, g.z)).mul(0.055);
      const grow = size.mul(lit(length(here.sub(eye)), seen));
      return { p: here.add(right.mul(g.x.mul(grow))).add(up.mul(g.y.add(beat).mul(grow))), right, up, way };
    };
    if (looksBack(builder)) positionPrevious.assign(swims(windTimeWas, wayOf(name, ledWas)).p);
    const { p, right, up, way } = swims(windTime, w), { albedo, normal, world, fx } = coverVaryings, n = attribute<'vec3'>('normal', 'vec3');
    albedo.assign(paint.rgb.mul(w.dice.mul(0.16).add(0.92)));
    normal.assign(normalize(right.mul(n.x).add(up.mul(n.y)).sub(way.mul(n.z))));
    world.assign(p);
    fx.assign(vec4(0, paint.w.mul(3.2), 1, 0.02)); // wet
    return p;
  }), undefined, true);
}
const high1Of = (w: ReturnType<typeof wayOf>, d: Float) => w.high1(floor(w.rises(d)));

/** Drops of one burst, and the bursts one makes: where it comes out and where it goes in. */
const DROPS = 78, MIST = 12;
/** The drops: `position` x and y across the card, z which burst; `drop` its way out, how hard and its lot. The last card of a burst is the foam it leaves, which lies on the water. */
export function burstShape() {
  const p: number[] = [], own: number[] = [], index: number[] = [];
  for (let b = 0; b < 2; b++) for (let k = 0; k <= DROPS; k++) {
    const first = p.length / 3, r = (q: number) => { const v = Math.sin((k + b * 57) * 127.1 + q * 311.7) * 43758.5453; return v - Math.floor(v); };
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { p.push(x, y, b); own.push(r(1) * Math.PI * 2, r(2), r(3), k === DROPS ? 1 : k < MIST ? 0.5 : 0); }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { p, own, index };
}

/** The water they break: a crown of drops thrown up and forward, and a patch of foam that spreads and is gone. It lights up blue by night. */
export function createBurstMaterial(name: PodName, led: Led | null = null) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), { seen, long } = PODS[name], w = wayOf(name, led);
  const g = positionGeometry, own = attribute<'vec4'>('drop', 'vec4'), foam = own.w.greaterThan(0.75), mist = own.w.greaterThan(0.25).and(foam.not());
  const d = w.gone(windTime), r = w.rises(d), into = g.z; // 0 where it comes out, 1 where it goes in
  const since = r.sub(into.mul(w.air)), k = floor(since), age = fract(since).mul(w.period).toVar(), broke = d.sub(fract(since).mul(w.stride));
  const hit = w.high1(k), power = select(hit.leaps, mix(float(0.62), float(1), into), float(0.24)).mul(Math.sqrt(long / 2.5)).toVar();
  const spot = w.flat(broke).toVar(), ahead = normalize(w.flat(broke.add(0.5)).sub(spot)).toVar();
  const ring = vec2(cos(own.x), sin(own.x)), speed = own.y.mul(0.8).add(0.35), up = float(6.4).mul(own.z.mul(0.75).add(0.35)).mul(power);
  const flung = spot.add(ring.mul(long * 0.09)).add(ring.mul(speed.mul(2.1).mul(power)).add(ahead.mul(power.mul(2.4))).mul(age));
  const y = up.mul(age).sub(age.mul(age).mul(4.9)), whole = select(y.greaterThan(-0.25), smoothstep(0, 0.05, age), float(0));
  const far = length(vec3(spot.x, SEA_LEVEL, spot.y).sub(eye)), seen1 = lit(far, seen).mul(smoothstep(0.85, 1, w.come)).toVar();
  const at = vec3(flung.x, float(SEA_LEVEL).add(y), flung.y), look = normalize(at.sub(cameraPosition));
  // A drop is drawn out along its flight; what is as fine as mist hangs round. From far off they are drawn wider, or a pixel would lose them.
  const fly = vec3(ring.mul(speed.mul(2.1).mul(power)).add(ahead.mul(power.mul(2.4))), 0).xzy.add(vec3(0, up.sub(age.mul(9.8)), 0)), along = normalize(select(mist, vec3(0, 1, 0), fly)), side = normalize(cross(look, along));
  const size = select(mist, mix(float(0.24), float(0.5), own.y).mul(age.mul(1.6).add(0.5)), mix(float(0.028), float(0.075), own.y.mul(own.y))).mul(power.mul(0.7).add(0.4)).mul(far.mul(0.018).add(1)).mul(whole).mul(seen1);
  const card = at.add(side.mul(g.x.mul(size))).add(along.mul(g.y.mul(size).mul(select(mist, float(1), length(fly).mul(0.22).add(1)))));
  const spread = float(1).sub(exp(age.mul(-1.3))).mul(1.6).add(0.5).mul(power).mul(long * 0.42).mul(seen1), lies = spot.add(ahead.mul(age.mul(0.7))).add(vec2(g.x, g.y).mul(spread)).toVar();
  const wave = swell(lies, swellHeight(lies, waterShape(lies).x, float(1))).disp;
  m.positionNode = select(foam, vec3(lies.x, wave.y.add(SEA_LEVEL + 0.05), lies.y), card);
  const t = varying(vec4(age, power, own.w, own.z)), q = uv().sub(0.5).mul(2), round = length(q), lace = texture(water.webs, varying(lies as unknown as Vec2).div(2.3)).g;
  const drop = smoothstep(1, 0.15, round).mul(smoothstep(1.5, 0.5, t.x)).mul(select(t.z.greaterThan(0.25), float(0.3), float(0.95)));
  const patch = smoothstep(1, 0.35, round.add(lace.sub(0.5).mul(0.7))).mul(smoothstep(0.12, 0.5, lace.add(float(0.4).sub(t.x.mul(0.2))))).mul(smoothstep(2.4, 0.3, t.x)).mul(smoothstep(0, 0.1, t.x)).mul(0.75);
  const light = water.sunLight.mul(0.95).add(water.skyLight.mul(1.1)) as unknown as Vec3;
  m.colorNode = vec4(mix(light, vec3(0.05, 0.75, 1.15), nightShare.mul(0.8)), select(t.z.greaterThan(0.75), patch, drop));
  m.name = 'pod water';
  return m;
}
