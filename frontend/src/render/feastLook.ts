// feastLook.ts: fireworks (world/feast.ts) and the paper lanterns that rise with them, each one draw. A spark's whole way is worked out from its shell's age: it is
// thrown, the air holds it, it falls and goes out; so nothing is written while they burn but the shells that are up.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraPosition, cos, cross, dot, exp, float, floor, Fn, fract, instanceIndex, int, length, max, min, mix, normalize, positionGeometry, pow, select, sin, smoothstep, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { BURNS_S, KINDS } from '../world/feast.ts';
import { WIND_DIR } from './wind.ts';
import { windTime } from './windNode.ts';

/** The most shells up at once, and the most sparks one has. */
export const SHELLS = 14, SPARKS = 260;
/** Red, gold, green, blue, violet, rose: in light, brighter than any paper. */
const HUES = [[1.3, 0.035, 0.03], [1.15, 0.48, 0.05], [0.03, 1.05, 0.16], [0.03, 0.26, 1.6], [0.5, 0.05, 1.5], [1.35, 0.09, 0.42]] as const;

/** One shell as the card reads it: where it bursts and seconds since (below nought while it climbs); its first colour and its kind; its second and how wide it
 *  opens; how far under its burst it was lit, its turn, and how long it climbs. */
export interface Slot { at: THREE.Vector4; one: THREE.Vector4; two: THREE.Vector4; how: THREE.Vector4 }
export const hue = (k: number): readonly [r: number, g: number, b: number] => HUES[k]!;

export function fireworks() {
  const slots: Slot[] = Array.from({ length: SHELLS }, () => ({ at: new THREE.Vector4(0, 0, 0, 1e3), one: new THREE.Vector4(), two: new THREE.Vector4(), how: new THREE.Vector4(1, 0, 1, 0) }));
  const of = (k: keyof Slot) => { const list = uniformArray<'vec4'>(slots.map((s) => s[k]), 'vec4'); return (i: Float) => list.element(int(i)) as unknown as Vec4; };
  const [ats, ones, twos, hows] = [of('at'), of('one'), of('two'), of('how')], each = uniform(SPARKS);
  const plane = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), g = new THREE.InstancedBufferGeometry(), r = makeSeededRandom('fireworks'), dice: number[] = [];
  g.index = plane.index;
  for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, plane.getAttribute(a));
  for (let i = 0; i < SHELLS * SPARKS; i++) dice.push(r(), r(), r(), r());
  g.setAttribute('dice', new THREE.InstancedBufferAttribute(new Float32Array(dice), 4));

  const m = new MeshBasicNodeMaterial({ name: 'fireworks', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const shine = varying(vec4(0), 'vSpark'), soft = varying(float(0), 'vSoft');
  const is = (kind: Float, name: (typeof KINDS)[number]) => kind.sub(KINDS.indexOf(name)).abs().lessThan(0.5);
  m.positionNode = Fn(() => {
    const d = attribute<'vec4'>('dice', 'vec4'), i = float(instanceIndex), slot = floor(i.div(each)).toVar(), j = i.sub(slot.mul(each)).toVar(), f = j.add(0.5).div(each);
    const at = ats(slot).toVar(), one = ones(slot).toVar(), two = twos(slot).toVar(), how = hows(slot).toVar(), age = at.w, kind = one.w.toVar(), wide = two.w;
    const willow = is(kind, 'willow'), palm = is(kind, 'palm'), ring = is(kind, 'ring'), heart = is(kind, 'heart'), crackle = is(kind, 'crackle');
    // Which way it is thrown: evenly over a ball, turned its own way; on a tilted hoop with a small ball in it; in a few thick arms; or along the line of a heart, that faces the Hearth.
    const y = float(1).sub(f.mul(2)), a = j.mul(2.399963).add(how.y), s = pow(max(float(1).sub(y.mul(y)), 0), 0.5), ball = vec3(cos(a).mul(s), y, sin(a).mul(s)).toVar();
    const u = f.mul(6.28318), hoop = vec3(cos(u), sin(u).mul(0.34), sin(u)).toVar(), core = fract(j.mul(0.25)).lessThan(0.2);
    const arm = floor(d.x.mul(11)), pa = arm.mul(2.399963).add(how.y), py = float(0.85).sub(arm.div(11).mul(1.25)), arms = vec3(cos(pa).mul(pow(float(1).sub(py.mul(py)), 0.5)), py, sin(pa).mul(pow(float(1).sub(py.mul(py)), 0.5)));
    const hs = sin(u), line = vec3(hs.mul(hs).mul(hs), cos(u).mul(13).sub(cos(u.mul(2)).mul(5)).sub(cos(u.mul(3)).mul(2)).sub(cos(u.mul(4))).div(16).add(0.12), 0);
    const way = select(heart, line, select(palm, normalize(arms.add(d.yzw.sub(0.5).mul(0.16))), select(ring, select(core, ball.mul(0.42), hoop), ball))).toVar();
    const uneven = select(heart.or(ring), d.y.mul(0.05).add(0.97), d.y.mul(0.24).add(0.84)), drag = select(willow, float(1.15), select(palm, 1.3, 1.9)).toVar(), falls = select(willow, float(3.4), select(palm, 3, 1.5)).toVar();
    const lasts = select(willow, float(BURNS_S - 0.1), select(palm, 3.4, select(crackle, 3.2, 2.7))).mul(d.z.mul(0.3).add(0.7)).toVar();
    const thrown = (t: Float) => { const e = float(1).sub(exp(t.mul(drag).negate())); return at.xyz.add(way.mul(e.mul(wide).mul(uneven))).sub(vec3(0, falls.mul(t.sub(e.div(drag))), 0)) as unknown as Vec3; };
    // Before that it climbs, slower and slower, with a tail of sparks shed behind it.
    const climb = (t: Float) => { const k = max(t.div(how.z).add(1), 0), e = float(1).sub(k.oneMinus().mul(k.oneMinus())); return vec3(at.x.add(sin(k.mul(5).add(how.y)).mul(0.7)), at.y.sub(how.x.mul(e.oneMinus())), at.z) as unknown as Vec3; };
    const up = age.lessThan(0), tail = j.mul(0.018), shed = d.xyz.sub(0.5).mul(j.mul(0.05)), long = select(willow, float(0.75), select(palm, 0.6, select(heart, 0.12, 0.34)));
    const lag = select(palm, d.w.mul(d.w).mul(0.7), select(willow, d.w.mul(0.3), 0)), then = max(age.sub(lag), 0);
    const p0 = select(up, climb(age.sub(tail)).add(shed), thrown(then)).toVar(), p1 = select(up, climb(age.sub(tail).sub(0.05)).add(shed), thrown(max(then.sub(long), 0))).toVar();
    const lives = age.div(lasts).toVar(), there = select(up, select(j.lessThan(26).and(age.sub(tail).greaterThan(how.z.negate())), float(1), 0), select(lives.lessThan(1), float(1), 0));
    // What burst glows for a moment as one soft ball: its first spark is that.
    const glow = j.lessThan(0.5).and(up.not()), flash = exp(age.mul(-2.4)).mul(smoothstep(-0.01, 0.05, age));
    const away = length(p0.sub(cameraPosition)).toVar(), look = p0.sub(cameraPosition).div(max(away, 0.1)).toVar(), run = p0.sub(p1).add(vec3(0, 1e-3, 0)).toVar();
    const along = normalize(run).toVar(), side = normalize(cross(look, along)).toVar(), thick = max(away.mul(0.0062), 0.34).mul(select(willow, 0.75, 1)).mul(there).toVar();
    const spark = p1.add(run.mul(uv().y)).sub(along.mul(thick)).add(along.mul(uv().y.mul(thick).mul(2))).add(side.mul(positionGeometry.x.mul(thick)));
    const right = normalize(cross(look, vec3(0, 1, 0))), top = cross(right, look), size = wide.mul(0.95).mul(select(lives.lessThan(1), 1, 0));
    const ball0 = at.xyz.add(right.mul(positionGeometry.x.mul(size))).add(top.mul(uv().y.sub(0.5).mul(2).mul(size)));
    // White hot, then its first colour, then its second; a willow dies as gold embers, and what crackles goes out in white glitter.
    const lit = mix(mix(vec3(1.5, 1.4, 1.25), one.xyz, smoothstep(0, 0.07, lives)), select(ring.and(core), one.xyz.mul(0.7).add(0.3), two.xyz), smoothstep(0.4, 0.75, lives));
    const beat = fract(sin(floor(windTime.mul(11).add(d.x.mul(50))).add(d.y.mul(91)).mul(12.9898)).mul(43758.5)), glitter = select(crackle, smoothstep(0.45, 0.6, lives).mul(beat.greaterThan(0.72).select(3.4, 0.15).sub(1)).add(1), beat.mul(0.35).add(0.8));
    const fade = pow(max(lives.oneMinus(), 0), select(willow, 1.1, 0.75)).mul(glitter);
    const hot = select(crackle, mix(lit, vec3(1.3, 1.25, 1.1), smoothstep(0.5, 0.65, lives)), select(willow, mix(lit, vec3(1, 0.5, 0.16), smoothstep(0.1, 0.4, lives)), lit));
    shine.assign(select(glow, vec4(one.xyz.mul(0.7).add(0.12), flash.mul(0.6)), select(up, vec4(vec3(1.4, 0.8, 0.36), j.mul(-0.12).exp().mul(2.6)), vec4(hot, fade.mul(5.5)))));
    soft.assign(select(glow, 1, 0));
    return select(glow, ball0, spark);
  })() as unknown as Vec3;
  const q = uv().sub(vec2(0.5, 0.5)).mul(2), round = smoothstep(1, 0, length(q)), edge = max(q.x.abs().oneMinus(), 0), core = edge.mul(edge).mul(0.35).add(pow(edge, 7).mul(1.2)), head = pow(uv().y, 1.6).mul(smoothstep(1, 0.9, uv().y));
  m.colorNode = vec4(shine.xyz.mul(shine.w).mul(mix(core.mul(head), round.pow(4).mul(0.6), soft)), 1);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'fireworks'; mesh.frustumCulled = false; mesh.renderOrder = 6;
  return { mesh, slots, /** How many sparks each has now. */ count(n: number) { each.value = Math.min(SPARKS, n); g.instanceCount = SHELLS * each.value; } };
}

/** How long a lantern is seen, seconds, and how many there are. */
export const LANTERN_S = 150, LANTERNS = 60;
/** Paper lanterns: let go one after another round the Hearth, they rise, sway and go with the wind until they are one more star. `into`: seconds since the first. */
export function lanterns(ground: number) {
  const shape = new THREE.CylinderGeometry(0.34, 0.24, 0.72, 10, 3, true), dome = new THREE.SphereGeometry(0.34, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1).translate(0, 0.36, 0);
  const g = new THREE.InstancedBufferGeometry(), r = makeSeededRandom('lanterns'), dice: number[] = [], into = uniform(-1);
  const n = shape.getAttribute('position').count, joined = (a: 'position' | 'normal') => new THREE.BufferAttribute(new Float32Array([...shape.getAttribute(a).array, ...dome.getAttribute(a).array]), 3);
  g.setAttribute('position', joined('position')); g.setAttribute('normal', joined('normal'));
  g.setIndex([...shape.index!.array, ...[...dome.index!.array].map((i) => i + n)]);
  for (let i = 0; i < LANTERNS; i++) dice.push(r(), r(), r(), r());
  g.setAttribute('dice', new THREE.InstancedBufferAttribute(new Float32Array(dice), 4));
  g.instanceCount = LANTERNS;
  const m = new MeshBasicNodeMaterial({ name: 'paper lanterns', side: THREE.DoubleSide, fog: false }), d = attribute<'vec4'>('dice', 'vec4');
  const age = into.sub(float(instanceIndex).mul(1.25)).sub(d.x.mul(1.4)).toVar(), a = d.y.mul(6.283), out = d.z.mul(17).add(5), t = max(age, 0);
  const rise = t.mul(d.w.mul(0.5).add(0.95)).sub(float(1).sub(exp(t.mul(-0.5))).mul(1.4)), sway = vec3(sin(t.mul(0.31).add(d.x.mul(40))), 0, cos(t.mul(0.27).add(d.y.mul(40)))).mul(min(t.mul(0.12), 2.6));
  const at = vec3(cos(a).mul(out), rise.add(ground + 1.5), sin(a).mul(out)).add(sway).add(vec3(WIND_DIR[0], 0, WIND_DIR[1]).mul(t.mul(t).mul(0.0042).add(t.mul(0.1)))).toVar();
  const away = length(at.sub(cameraPosition)), size = max(away.mul(0.0034), 1).mul(smoothstep(0, 1.2, age)).mul(smoothstep(LANTERN_S, LANTERN_S * 0.85, age)), tilt = sin(t.mul(0.9).add(d.x.mul(9))).mul(0.09);
  m.positionNode = at.add(vec3(positionGeometry.x.add(positionGeometry.y.mul(tilt)), positionGeometry.y, positionGeometry.z).mul(size));
  // The flame hangs in its open foot: the paper is brightest there and red at its crown.
  const up = varying(positionGeometry.y.add(0.36).div(0.83)), flick = varying(sin(windTime.mul(7).add(d.x.mul(60))).mul(sin(windTime.mul(11.3).add(d.y.mul(60)))).mul(0.1).add(1)), facing = varying(dot(normalize(attribute<'vec3'>('normal', 'vec3')), normalize(cameraPosition.sub(at))).abs());
  m.colorNode = mix(vec3(2.9, 1.65, 0.62), vec3(1.15, 0.24, 0.06), smoothstep(0.05, 1, up)).mul(facing.mul(0.45).add(0.6)).mul(flick);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'paper-lanterns'; mesh.frustumCulled = false;
  return { mesh, into };
}
