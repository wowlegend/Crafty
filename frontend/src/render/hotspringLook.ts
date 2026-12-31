// hotspringLook.ts: how a warm spring looks (world/hotspring.ts): stone that the water has laid down for ages, cream at the rims and rust where it runs; milky
// blue water; the steam over it; and what the vent throws into the air. All of it moves by the clock alone.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraPosition, cos, cross, dot, exp, float, fract, instanceIndex, length, max, min, mix, mx_noise_float, normalize, positionGeometry, positionWorld, pow, reflect, select, sin, smoothstep, texture, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { POOL, pools, VENT, type Shaped } from '../world/hotspring.ts';
import { ERUPTS, JET_M } from '../world/hotspringClock.ts';
import { nightShare } from './coverNodes.ts';
import { water } from './waterNodes.ts';
import { WIND_DIR } from './wind.ts';
import { windTime } from './windNode.ts';

/** The shape as three has it. */
export function geometryOf({ position, normal, own, index }: Shaped): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setAttribute('own', new THREE.BufferAttribute(own, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** The stone. `own`: how open it stands, how wet, how near a rim, its dice. */
export function springStone() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), own = attribute<'vec4'>('own', 'vec4'), p = positionGeometry, n = varying(attribute<'vec3'>('normal', 'vec3')) as unknown as Vec3;
  const broad = mx_noise_float(p.mul(0.55)), run = mx_noise_float(vec3(p.x.mul(2.3), p.y.mul(0.35), p.z.mul(2.3))).toVar(), fine = mx_noise_float(p.mul(9)).toVar(), wall = smoothstep(0.75, 0.2, n.y).toVar();
  // It hangs down every wall in folds, as wax does: `folds` is how far they stand out, and the side of one is turned from its middle.
  const side = normalize(vec3(n.z.negate(), 0, n.x).add(vec3(0, 0, 1e-4))).toVar();
  const folds = (q: Vec3) => { const s = vec3(q.x, q.y.mul(0.1), q.z); return mx_noise_float(s.mul(1.35)).abs().oneMinus().mul(0.62).add(mx_noise_float(s.mul(3.7).add(7)).abs().oneMinus().mul(0.38)) as Float; };
  const stands = folds(p as unknown as Vec3).toVar(), turned = folds(p.add(side.mul(0.09)) as unknown as Vec3).sub(stands).div(0.09);
  m.normalNode = transformNormalToView(normalize(n.sub(side.mul(turned.mul(0.4).mul(wall)))) as unknown as Vec3) as never;
  const cleft = smoothstep(0.84, 0.5, stands).mul(wall).toVar();
  const cream = mix(vec3(0.72, 0.65, 0.55), vec3(0.83, 0.82, 0.79), own.z), rust = mix(vec3(0.68, 0.36, 0.17), vec3(0.64, 0.5, 0.26), smoothstep(-0.3, 0.3, broad));
  const stain = smoothstep(0, 0.42, run.add(broad.mul(0.5)).add(own.w.sub(0.5).mul(0.35)).add(cleft.mul(0.2))).mul(wall).mul(own.z.oneMinus().mul(0.85).add(0.08));
  m.colorNode = mix(cream, rust, stain).mul(fine.mul(0.14).add(0.95)).mul(own.x.mul(0.6).add(0.4)).mul(cleft.mul(-0.42).add(1)) as unknown as Vec3;
  // Little steps down every wall, a hand high, where the water has laid its lines.
  const line = sin(p.y.mul(17).add(run.mul(9)).add(broad.mul(9)).add(fine.mul(1.5)));
  m.aoNode = own.x;
  m.roughnessNode = mix(float(0.82), float(0.3), own.y.mul(smoothstep(-0.2, 0.3, run)));
  m.colorNode = (m.colorNode as unknown as Vec3).mul(line.mul(wall).mul(0.045).add(1)) as never;
  // What runs down it catches the light.
  const film = smoothstep(0.28, 0.62, mx_noise_float(vec3(p.x.mul(5), p.y.mul(0.9).add(windTime.mul(1.5)), p.z.mul(5)))).mul(wall).mul(own.y).mul(smoothstep(-0.1, 0.35, run));
  m.emissiveNode = (water.sunLight.mul(0.5).add(water.skyLight.mul(0.8)) as unknown as Vec3).mul(film).mul(0.42);
  // From afar the pools are painted on (hotspring.ts `POOL`): blue-green by day, a light by night.
  const pool = smoothstep(1.4, 1.6, own.w), blue = mix(vec3(0.02, 0.4, 0.5), vec3(0.08, 0.62, 0.62), own.w.sub(POOL));
  m.colorNode = mix(m.colorNode as unknown as Vec3, blue, pool) as never;
  m.emissiveNode = mix(m.emissiveNode as unknown as Vec3, blue.mul(nightShare.mul(0.42).add(0.05)), pool) as never;
  m.name = 'spring stone';
  return m;
}

/** The water in the pools. `own`: 0 in the middle to 1 at the rim, its dice, how high it stands. */
export function springWater() {
  const m = new MeshBasicNodeMaterial(), own = attribute<'vec4'>('own', 'vec4'), rim = own.x, p = positionWorld, t = windTime;
  const a = texture(water.ripples, p.xz.div(1.7).add(vec2(t.mul(0.06), t.mul(0.045)))), b = texture(water.ripples, p.xz.div(3.1).sub(vec2(t.mul(0.05), t.mul(-0.03))).add(own.y));
  // It wells up in the middle and runs to the rim.
  const slope = a.rg.sub(0.5).add(b.rg.sub(0.5)).mul(0.34) as unknown as Vec2, n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
  const look = normalize(cameraPosition.sub(p)).toVar(), fresnel = pow(float(1).sub(max(dot(n, look), 0)), 5).mul(0.9).add(0.03);
  const cloud = mx_noise_float(vec3(p.xz.mul(0.5), t.mul(0.05))).mul(0.12), deep = smoothstep(0.98, 0.25, rim.add(cloud)).toVar();
  const milk = mix(mix(vec3(0.62, 0.9, 0.84), vec3(0.1, 0.66, 0.7), smoothstep(0, 0.45, deep)), mix(vec3(0.015, 0.34, 0.5), vec3(0.03, 0.42, 0.42), own.y), smoothstep(0.35, 1, deep));
  const web = texture(water.webs, p.xz.div(2.6).add(slope.mul(0.4)).add(vec2(t.mul(0.03), t.mul(-0.02)))).g;
  const light = (water.sunLight.mul(0.85).add(water.skyLight.mul(1.15)) as unknown as Vec3).toVar(), day = nightShare.oneMinus();
  const body = milk.mul(light).mul(web.mul(web).mul(0.5).mul(deep.oneMinus().mul(0.7).add(0.3)).mul(day).add(0.86));
  const up = reflect(look.negate(), n), sky = mix(water.skyHorizon, water.skyTop, smoothstep(0.02, 0.6, up.y)) as unknown as Vec3, spark = pow(max(dot(up, water.keyDir), 0), 420).mul(3);
  // The crust it leaves where it stands still; and by night a light of its own, which is what draws one up here.
  const crust = smoothstep(0.93, 0.995, rim.add(web.mul(0.03)));
  const own2 = mix(vec3(0.06, 0.62, 0.66), vec3(0.1, 0.45, 0.8), own.y).mul(deep.mul(0.6).add(0.4)).mul(sin(t.mul(0.5).add(own.y.mul(20)).sub(own.z.mul(0.5))).mul(0.16).add(0.62)).mul(nightShare).mul(0.55);
  m.colorNode = vec4(mix(mix(body, sky, fresnel), light.mul(vec3(0.9, 0.87, 0.8)), crust.mul(0.8)).add(water.keyColor.mul(spark)).add(own2), 1);
  m.name = 'spring water';
  return m;
}

/** `n` cards with four throws of the dice each, and for steam the pool each rises from. */
function cards(name: string, n: number, from: (r: () => number) => readonly [number, number, number, number]) {
  const plane = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(), r = makeSeededRandom(name), dice: number[] = [], home: number[] = [];
  g.index = plane.index;
  for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, plane.getAttribute(a));
  for (let i = 0; i < n; i++) { dice.push(r(), r(), r(), r()); home.push(...from(r)); }
  g.setAttribute('dice', new THREE.InstancedBufferAttribute(new Float32Array(dice), 4)); g.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(home), 4));
  g.instanceCount = n;
  return g;
}
/** Where the spring stands: its turn and place, and seconds into its round (hotspringClock.ts). */
export const springPlace = () => ({ at: uniform(new THREE.Vector3()), turn: uniform(new THREE.Vector2(1, 0)), into: uniform(0) });
type Placed = ReturnType<typeof springPlace>;
const toWorld = ({ at, turn }: Placed, p: Vec3) => vec3(p.x.mul(turn.x).add(p.z.mul(turn.y)), p.y, p.z.mul(turn.x).sub(p.x.mul(turn.y))).add(at);
const downwind = vec3(WIND_DIR[0], 0, WIND_DIR[1]);
/** A card `size` across about `at`, turned to the eye. */
const facing = (at: Vec3, size: Float, along: Vec3 = vec3(0, 1, 0), stretch: Float = float(1)) => {
  const look = normalize(at.sub(cameraPosition)), side = normalize(cross(look, along)), top = normalize(cross(side, look));
  return at.add(side.mul(positionGeometry.x.mul(size))).add(top.mul(positionGeometry.y.mul(size).mul(stretch)));
};
const lit = () => water.sunLight.mul(0.8).add(water.skyLight.mul(1.25)) as unknown as Vec3;
/** Curls of steam, one card's worth: soft, torn at its edge, never twice the same. */
const curl = (dice: Vec4, age: Float) => {
  const q = uv().sub(0.5).mul(2), torn = mx_noise_float(vec3(q.mul(1.3).add(dice.xy.mul(30)), age.mul(1.4).add(dice.z.mul(9)))).mul(0.55).add(mx_noise_float(vec3(q.mul(3.1).sub(dice.zw.mul(30)), age.mul(2.2))).mul(0.25));
  return smoothstep(1, 0.1, length(q).add(torn)) as unknown as Float;
};
const airy = (name: string) => { const m = new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide }); return m; };

/** Steam that lifts off every pool and leans downwind. */
export function steam(place: Placed, n: number) {
  const list = pools(), g = cards('spring steam', n, (r) => { const p = list[Math.floor(r() ** 1.3 * list.length)]!, a = r() * 6.283, d = Math.sqrt(r()) * p.wide * 0.8; return [p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d, p.wide]; });
  const m = airy('spring steam'), dice = attribute<'vec4'>('dice', 'vec4'), home = attribute<'vec4'>('home', 'vec4');
  const age = fract(windTime.mul(dice.x.mul(0.05).add(0.1)).add(dice.y)).toVar(), high = age.mul(dice.z.mul(3).add(2.6)), at = toWorld(place, vec3(home.x, home.y.add(high).add(0.2), home.z)).add(downwind.mul(age.mul(age).mul(4.2)));
  m.positionNode = facing(at, age.mul(2.1).add(0.7).mul(dice.w.mul(0.5).add(0.75)));
  const t = varying(age), off = varying(length(at.sub(cameraPosition)));
  m.colorNode = vec4(lit().mul(mix(vec3(1), vec3(0.35, 0.85, 1.1), nightShare.mul(0.75))), curl(varying(dice) as unknown as Vec4, t).mul(smoothstep(0, 0.18, t)).mul(smoothstep(1, 0.4, t)).mul(smoothstep(1.5, 7, off)).mul(0.3));
  return new THREE.Mesh(g, m);
}

/** What always hangs over the vent: a tall leaning plume of steam, by which one finds the place from the next hill. */
export function plume(place: Placed, n = 11) {
  const g = cards('spring plume', n, () => [0, 0, 0, 0]), m = airy('spring plume'), dice = attribute<'vec4'>('dice', 'vec4');
  const seat = float(instanceIndex).div(n), age = fract(windTime.mul(0.045).add(seat)).toVar(), at = toWorld(place, vec3(VENT.x, age.mul(30).add(VENT.y + 0.6), VENT.z)).add(downwind.mul(age.mul(age).mul(15))).add(vec3(sin(dice.x.mul(40).add(age.mul(5))).mul(age).mul(1.6), 0, 0));
  m.positionNode = facing(at, age.mul(6.5).add(0.9).mul(dice.w.mul(0.35).add(0.85)), vec3(0, 1, 0), float(1.35));
  const t = varying(age), sun = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), water.keyDir), 0), 5).mul(0.6).add(1), off = varying(length(at.sub(cameraPosition)));
  m.colorNode = vec4(lit().mul(sun).mul(mix(vec3(1), vec3(0.4, 0.85, 1.1), nightShare.mul(0.7))), curl(varying(dice) as unknown as Vec4, t.mul(2)).mul(smoothstep(0, 0.1, t)).mul(smoothstep(1, 0.35, t)).mul(smoothstep(2, 9, off)).mul(0.42));
  return new THREE.Mesh(g, m);
}

/** The water that stands over the vent while it throws: one card, turned to the eye about its height, torn into streaks that run up it. */
export function column(place: Placed) {
  const g = new THREE.PlaneGeometry(1, 1, 2, 24).translate(0, 0.5, 0), m = airy('spring column'), { into } = place, h = positionGeometry.y, high = h.mul(JET_M * 1.02);
  const stem = toWorld(place, vec3(VENT.x, high.add(VENT.y - 0.7), VENT.z)).add(downwind.mul(h.mul(h).mul(2.2))), look = normalize(vec3(stem.x.sub(cameraPosition.x), 0, stem.z.sub(cameraPosition.z)));
  const wide = h.pow(1.5).mul(5.6).add(1.5), shown = varying(smoothstep(0, 0.12, into).mul(smoothstep(ERUPTS.for + 1.6, ERUPTS.for, into)));
  m.positionNode = stem.add(cross(look, vec3(0, 1, 0)).mul(positionGeometry.x.mul(wide)));
  const x = uv().x.sub(0.5), w = varying(wide), run = into.mul(15), broad = mx_noise_float(vec3(x.mul(w).mul(1.1), varying(high).sub(run).mul(0.16), 3.7)).toVar(), fine = mx_noise_float(vec3(x.mul(w).mul(5.5), varying(high).sub(run.mul(1.15)).mul(0.42), 9.1)).toVar();
  // Its head climbs, hangs and drops again; its foot leaves the vent when the hill has no more to give.
  const head = smoothstep(0, 1.3, into).mul(sin(into.mul(3.1)).mul(0.05).add(0.93)).mul(smoothstep(ERUPTS.for + 1.2, ERUPTS.for - 1, into).mul(0.45).add(0.55)), foot = smoothstep(ERUPTS.for - 0.5, ERUPTS.for + 1.3, into);
  const up = varying(h), torn = up.mul(0.75).sub(0.42), body = smoothstep(torn, torn.add(0.5), fine.mul(0.62).add(broad.mul(0.55)).add(0.2)), side = smoothstep(0.5, 0.2, x.abs().add(broad.mul(0.14)).add(fine.mul(0.05)));
  const ends = smoothstep(head, head.sub(0.3), up.add(broad.mul(0.16))).mul(smoothstep(foot.sub(0.05), foot.add(0.12), up.add(0.06).add(broad.mul(0.1))));
  m.colorNode = vec4(lit().mul(mix(vec3(0.6, 0.86, 0.92), vec3(1.08), fine.add(0.45).clamp(0, 1).max(up))).add(vec3(0.08, 0.5, 0.62).mul(nightShare).mul(up.oneMinus().mul(0.6).add(0.2))), body.mul(side).mul(ends).mul(shown).mul(0.92));
  return new THREE.Mesh(g, m);
}

/** What the vent throws up (`jet`, drops that fall again) and the cloud that hangs over it after (`!jet`). */
export function eruption(place: Placed, n: number, jet: boolean) {
  const g = cards(jet ? 'spring jet' : 'spring cloud', n, () => [0, 0, 0, 0]), m = airy(jet ? 'spring jet' : 'spring cloud'), dice = attribute<'vec4'>('dice', 'vec4'), { into } = place;
  // Each drop leaves again and again while it lasts; one that would leave before or after is not there.
  const life = jet ? dice.z.mul(1.6).add(1.9) : dice.z.mul(5).add(7), born = jet ? into.sub(fract(into.div(life).add(dice.x)).mul(life)) : dice.x.mul(ERUPTS.for), age = max(into.sub(born), 0).toVar();
  const force = smoothstep(-0.4, 1.2, born).mul(smoothstep(ERUPTS.for + 0.2, ERUPTS.for - 1.8, born)).toVar(), there = select(born.greaterThan(0).and(born.lessThan(ERUPTS.for)).and(age.lessThan(life)), float(1), float(0));
  const a = dice.y.mul(6.283), out = dice.w.mul(dice.w), push = Math.sqrt(2 * 9.8 * JET_M);
  if (jet) {
    const v = force.mul(0.6).add(0.4).mul(push).mul(dice.x.mul(0.35).add(0.72)), side = out.mul(2.6).add(0.25), y = v.mul(age).sub(age.mul(age).mul(4.9));
    const at = toWorld(place, vec3(cos(a).mul(side.mul(age).add(0.3)).add(VENT.x), y.add(VENT.y), sin(a).mul(side.mul(age).add(0.3)).add(VENT.z))).add(downwind.mul(age.mul(age).mul(0.5))), rise = v.sub(age.mul(9.8));
    const far = length(at.sub(cameraPosition)), size = age.mul(0.035).add(0.035).add(dice.w.mul(0.05)).mul(far.mul(0.006).add(1)).mul(there);
    m.positionNode = facing(at, size, normalize(vec3(cos(a).mul(side), rise, sin(a).mul(side)).add(vec3(0, 0.01, 0))), min(rise.abs().mul(0.2).add(1), 4.5));
    const q = uv().sub(0.5).mul(2);
    m.colorNode = vec4(lit().mul(1.05).add(vec3(0.1, 0.5, 0.6).mul(nightShare).mul(0.5)), smoothstep(1, 0.1, length(q)).mul(varying(smoothstep(life, life.mul(0.6), age))).mul(0.85));
  } else {
    const h = float(1).sub(exp(age.mul(-0.55))).mul(JET_M * 1.12).mul(dice.w.mul(0.75).add(0.35)).mul(force.mul(0.4).add(0.6)), wide = age.mul(0.42).add(0.5);
    const at = toWorld(place, vec3(cos(a).mul(wide).mul(0.6).add(VENT.x), h.add(VENT.y), sin(a).mul(wide).mul(0.6).add(VENT.z))).add(downwind.mul(age.mul(age).mul(0.16).add(age.mul(0.4))));
    m.positionNode = facing(at, age.mul(0.55).add(1.1).mul(dice.y.mul(0.5).add(0.8)).mul(there));
    const t = varying(age.div(life)), sun = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), water.keyDir), 0), 5).mul(0.7).add(1);
    m.colorNode = vec4(lit().mul(sun).mul(mix(vec3(1), vec3(0.4, 0.85, 1.1), nightShare.mul(0.6))), curl(varying(dice) as unknown as Vec4, t.mul(3)).mul(smoothstep(0, 0.05, t)).mul(smoothstep(1, 0.3, t)).mul(0.55));
  }
  return new THREE.Mesh(g, m);
}
