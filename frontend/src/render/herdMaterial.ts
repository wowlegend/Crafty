// herdMaterial.ts: how a beast of a herd moves its body (world/herds.ts says where it is and how fast it goes): the card turns its legs, its neck and its tail by
// the stride it is in, so forty that gallop cost the page four numbers each. A foot that is down goes back as fast as the beast goes on, so none of them slides.
import {
  abs, attribute, cos, cross, float, Fn, fract, max, min, mix, modelWorldMatrix, mx_noise_float, normalize, positionGeometry, positionPrevious, select, sin, smoothstep, step, vec3, vec4, varying,
} from 'three/tsl';
import { DynamicDrawUsage, InstancedInterleavedBuffer, InterleavedBufferAttribute, type InstancedBufferGeometry } from 'three';
import type { NodeBuilder } from 'three/webgpu';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { CoverNodeMaterial, coverVaryings } from './coverNodes.ts';
import { looksBack } from './windNode.ts';
import { PART, STUFF } from './herdShape.ts';
import { gone } from './seeThroughNode.ts';

/** Metres a beast of a metre and some goes in one stride, at a walk and at a gallop: world/herds.ts counts its strides by them. */
export const STRIDE = { walk: 1.25, gallop: 4.3 } as const;
/** Floats of a beast: where it is and its heading; its stride, its gait, its head and its dice; the slope, the lean, where it looks and its size; the first two as they were a frame ago; its coat. */
export const BEAST_STRIDE = 24;
const WORDS = ['iAt', 'iGait', 'iLie', 'iWas', 'iGaitWas', 'iCoat'] as const;
/** Gives `shape` room for `most` beasts, all in one buffer: a card takes no more than eight. */
export function beastBuffer(shape: InstancedBufferGeometry, most: number) {
  const all = new InstancedInterleavedBuffer(new Float32Array(most * BEAST_STRIDE), BEAST_STRIDE, 1);
  all.setUsage(DynamicDrawUsage);
  WORDS.forEach((name, i) => shape.setAttribute(name, new InterleavedBufferAttribute(all, 4, i * 4)));
  shape.instanceCount = 0;
  return all;
}
/** How its hide is marked. */
export const COAT = { lyrehorn: 0, oryx: 1, caribou: 2, horse: 3 } as const;

const TAU = Math.PI * 2;
const is = (part: Float, n: number) => step(n - 0.5, part).mul(step(part, n + 0.5));
/** (y, z) turned about `at` by `a`: what hangs goes back, what stands goes forward. */
const turned = (p: Vec3, at: { y: Float; z: Float }, a: Float) => {
  const dy = p.y.sub(at.y), dz = p.z.sub(at.z), c = cos(a), s = sin(a);
  return vec3(p.x, at.y.add(dy.mul(c)).sub(dz.mul(s)), at.z.add(dy.mul(s)).add(dz.mul(c)));
};

/** What bends a point of a beast's model at `rest`, inside a shader: the words of its limb are herdShape.ts's `aPart`, `aHinge` and `aLook`. */
export function beastPose(rest: Vec3, part: Vec4, hinge: Vec4, look: Vec4) {
  const fore = is(part.x, PART.fore), hind = is(part.x, PART.hind), leg = fore.add(hind), neck = is(part.x, PART.neck).add(is(part.x, PART.mane)), tail = is(part.x, PART.tail), mane = is(part.x, PART.mane);
  /** `at`: where its feet are, and its heading; `gait`: where in its stride it is, how much of a gallop that is (under 0 it stands), how far its head is down, its dice; `lie`: up the slope, into the turn, how it is turned its head, its size. */
  const posed = (at: Vec4, gait: Vec4, lie: Vec4) => {
    const phase = gait.x, run = max(gait.y, 0).toVar(), goes = smoothstep(-1, -0.6, gait.y).toVar(), dice = fract(gait.w), slow = gait.x.mul(0.37).add(dice.mul(40));
    // A leg: down, and going back under the body, for so much of the stride; then folded, forward and down again.
    const c = fract(phase.add(mix(look.x, part.w, run))), duty = mix(float(0.62), 0.27, run), down = min(c.div(duty), 1), up = max(c.sub(duty), 0).div(duty.oneMinus()), swung = smoothstep(0, 1, up), lifts = sin(up.mul(Math.PI)).toVar();
    const ahead = mix(float(0.4), 0.68, run), behind = mix(float(0.42), 0.78, run), swing = mix(mix(ahead.negate(), behind, down), ahead.negate(), swung).mul(goes);
    const early = sin(min(up.mul(1.7), 1).mul(Math.PI)), fold = select(fore.greaterThan(0.5), lifts.mul(mix(float(0.85), 1.75, run)), early.mul(mix(float(0.5), 1.05, run)).sub(lifts.mul(mix(float(0.2), 0.7, run)))).mul(goes);
    // The back: it gathers and stretches once a stride at a gallop, and nods twice at a walk.
    const beat = phase.mul(TAU), pitch = sin(beat.add(0.7)).mul(0.1).mul(run), rise = sin(beat.sub(1.1)).mul(0.085).mul(run).add(sin(beat.mul(2)).mul(0.012).mul(goes));
    const graze = gait.z, bow = graze.mul(2.32).add(run.mul(sin(beat.add(0.2)).mul(0.13).add(0.3))).add(sin(beat.mul(2)).mul(0.05).mul(goes).mul(run.oneMinus())), nod = graze.mul(-1.5).sub(run.mul(0.42)).add(sin(slow.mul(3)).mul(0.05).mul(graze));
    const a = swing.mul(leg).add(bow.mul(neck)).add(run.mul(0.95).add(sin(slow.mul(2.3)).mul(0.12)).mul(tail)), b = fold.mul(leg).add(nod.mul(neck));
    const p = rest.toVar();
    // Its own hair flies: a mane and a long tail, further out the faster it goes.
    const flies = is(look.z, STUFF.hair), wave = sin(beat.mul(1).add(look.w.mul(5)).add(p.x.mul(9)));
    p.addAssign(vec3(wave.mul(0.035).add(sin(slow.mul(1.7).add(look.w.mul(3))).mul(0.02)), run.mul(mane).mul(step(0.03, abs(p.x))).mul(sin(beat.sub(look.w.mul(7))).mul(0.024).add(0.018)), run.mul(mane).mul(-0.09).mul(step(0.03, abs(p.x)))).mul(flies).mul(mix(look.w, float(1), mane)));
    p.assign(turned(p, { y: hinge.z, z: hinge.w }, b.mul(part.z)));
    // The haunch folds up under it as the leg comes forward: a thigh and a shin, where the model has one bone.
    const short = lifts.mul(hind.mul(mix(float(0.1), 0.24, run)).add(fore.mul(mix(float(0.03), 0.1, run)))).mul(goes).mul(part.y);
    p.assign(vec3(p.x, mix(p.y, hinge.x, short), p.z));
    p.assign(turned(p, { y: hinge.x, z: hinge.y }, a.mul(part.y)));
    // The head goes round to whoever comes near.
    const round = lie.z.mul(neck).mul(part.y.mul(part.y)), hx = p.x, hz = p.z.sub(0.34), rc = cos(round), rs = sin(round);
    p.assign(vec3(mix(hx, hx.mul(rc).add(hz.mul(rs)), neck), p.y, mix(p.z, hz.mul(rc).sub(hx.mul(rs)).add(0.34), neck)));
    p.assign(turned(p, { y: float(0.9), z: float(-0.05) }, pitch.negate()));
    p.y.addAssign(rise);
    p.mulAssign(lie.w);
    // On the slope, into the turn, and round to its heading.
    const fwd = vec3(sin(at.w).mul(cos(lie.x)), sin(lie.x), cos(at.w).mul(cos(lie.x))), flat = vec3(cos(at.w), 0, sin(at.w).negate()), side = normalize(flat.add(vec3(0, lie.y, 0))), above = cross(fwd, side);
    return { p: at.xyz.add(side.mul(p.x)).add(above.mul(p.y)).add(fwd.mul(p.z)), fwd, side, above, a: a.mul(part.y).add(b.mul(part.z)), pitch };
  };
  return posed;
}

export function createHerdMaterial() {
  const vRest = varying(positionGeometry, 'vHerdRest'), vPart = varying(vec4(attribute('aPart', 'vec4').x, attribute('aLook', 'vec4').z, attribute('aLook', 'vec4').w, attribute('iCoat', 'vec4').w), 'vHerdPart');
  /** A lock of hair: how far across it, 0 to 1 (under nought where there is none), and which. */
  const vLock = varying(vec4(attribute('aPart', 'vec4').w.sub(2), attribute('aLook', 'vec4').y, 0, 0), 'vHerdLock');
  const vSeed = varying(fract(attribute('iGait', 'vec4').w), 'vHerdSeed');
  const material = new CoverNodeMaterial('herds', Fn((_: unknown, builder: NodeBuilder) => {
    const coat = attribute('iCoat', 'vec4'), look = attribute('aLook', 'vec4'), posed = beastPose(positionGeometry, attribute('aPart', 'vec4'), attribute('aHinge', 'vec4'), look);
    if (looksBack(builder)) positionPrevious.assign(posed(attribute('iWas', 'vec4'), attribute('iGaitWas', 'vec4'), attribute('iLie', 'vec4')).p);
    const { p, fwd, side, above, a } = posed(attribute('iAt', 'vec4'), attribute('iGait', 'vec4'), attribute('iLie', 'vec4'));
    const { albedo, normal, world, fx } = coverVaryings, n = turned(attribute('normal', 'vec3'), { y: float(0), z: float(0) }, a);
    albedo.assign(coat.rgb);
    normal.assign(normalize(side.mul(n.x).add(above.mul(n.y)).add(fwd.mul(n.z))));
    world.assign(modelWorldMatrix.mul(vec4(p, 1)).xyz);
    // Its belly and the insides of its legs see less of the sky.
    const low = smoothstep(0.35, 1.05, positionGeometry.y);
    fx.assign(vec4(is(look.z, STUFF.hair).mul(0.25), 0.55, look.y.mul(mix(float(0.72), 1, low)), 0));
    return p;
  }), Fn(([base]: [Vec3]) => {
    gone({ size: 0.9, near: 2.2, ghost: 0.2 }).discard(); // a herd that ran between the lens and the hero was a wall of dark hide in the middle of a fight
    const y = vRest.y, z = vRest.z, x = abs(vRest.x), part = vPart.x, stuff = vPart.y, breed = vPart.w;
    const lyre = is(breed, COAT.lyrehorn), oryx = is(breed, COAT.oryx), caribou = is(breed, COAT.caribou), horse = is(breed, COAT.horse);
    const body = is(part, PART.body), fore = is(part, PART.fore), hind = is(part, PART.hind), leg = fore.add(hind), neck = is(part, PART.neck);
    const rough = mx_noise_float(vRest.mul(vec3(9, 9, 5)).add(vSeed.mul(31))), hairs = mx_noise_float(vRest.mul(vec3(70, 46, 24))), fine = mx_noise_float(vRest.mul(vec3(260, 190, 60)));
    const at = y.add(rough.mul(0.018)), pale = base.mul(0.35).add(vec3(0.5, 0.46, 0.4)), dark = base.mul(0.16);
    const c = base.mul(mix(float(0.8), 1.12, smoothstep(0.7, 1.2, y))).toVar();
    // The one with the lyre: white under, a dark band along the flank, a white rump, and a face with a blaze down it.
    const under = smoothstep(0.83, 0.79, at), band = smoothstep(0.785, 0.81, at).mul(smoothstep(0.885, 0.86, at)).mul(smoothstep(0.42, 0.3, z)).mul(smoothstep(-0.5, -0.34, z));
    const rump = smoothstep(-0.55, -0.61, z).mul(smoothstep(0.5, 0.7, y)), face = neck.mul(smoothstep(0.72, 0.76, z));
    c.assign(mix(c, pale, lyre.mul(max(max(under.mul(body), rump), max(face.mul(smoothstep(0.03, 0.02, x)), leg.mul(smoothstep(0.5, 0.35, y)).mul(0.5))))));
    c.assign(mix(c, dark, lyre.mul(max(band.mul(body), face.mul(smoothstep(0.025, 0.035, x)).mul(smoothstep(0.06, 0.05, x)).mul(0.6)))));
    // The oryx: pale as sand, with black from knee to shoulder, along the flank, on the tail and across the face.
    const thigh = leg.mul(smoothstep(0.44, 0.5, at)).mul(smoothstep(0.76, 0.66, at)), mask = face.mul(max(smoothstep(0.86, 0.88, z).mul(smoothstep(0.96, 0.93, z)), smoothstep(0.03, 0.04, x)));
    c.assign(mix(c, dark.mul(0.6), oryx.mul(min(max(max(band.mul(body), thigh), max(mask, max(is(part, PART.tail).mul(smoothstep(0.75, 0.68, y)), body.mul(smoothstep(0.02, 0.012, x)).mul(smoothstep(1, 1.1, y))))), 1))));
    c.assign(mix(c, vec3(0.8, 0.77, 0.7), oryx.mul(max(under.mul(body), leg.mul(smoothstep(0.42, 0.36, y))))));
    // The caribou: dark legs and back, a mane of pale long hair down its throat.
    const throat = max(neck.mul(smoothstep(0.8, 0.7, z)), body.mul(smoothstep(0.26, 0.42, z)));
    c.assign(mix(c, vec3(0.78, 0.74, 0.67), caribou.mul(min(throat.mul(0.85).add(rump).add(under.mul(body).mul(0.6)), 1))));
    c.assign(mix(c, dark.mul(1.5), caribou.mul(max(leg.mul(smoothstep(0.62, 0.4, y)).mul(0.75), face.mul(0.6)))));
    // A horse: its points are dark, and some wear white on the feet and down the face.
    const points = max(leg.mul(smoothstep(0.6, 0.36, y)), neck.mul(smoothstep(0.98, 1.08, z)).mul(0.7)), socks = step(0.55, fract(vSeed.mul(7.3).add(fore.mul(0.37)).add(step(0, vRest.x).mul(0.21))));
    c.assign(mix(c, dark.mul(0.8), horse.mul(points)));
    c.assign(mix(c, vec3(0.85, 0.82, 0.77), horse.mul(max(leg.mul(smoothstep(0.3, 0.27, at)).mul(socks), face.mul(smoothstep(0.022, 0.012, x)).mul(step(0.5, fract(vSeed.mul(3.7))))))));
    // Horn, hoof, eye and long hair.
    c.assign(mix(c, mix(vec3(0.1, 0.085, 0.07), vec3(0.42, 0.35, 0.26), caribou.add(smoothstep(1.9, 2.3, y).mul(0.3))), is(stuff, STUFF.horn)));
    c.assign(mix(c, vec3(0.055, 0.048, 0.042), is(stuff, STUFF.hoof)));
    c.assign(mix(c, vec3(0.008), is(stuff, STUFF.eye)));
    c.assign(mix(c, mix(base.mul(0.12), base.mul(1.5).add(0.12), step(0.62, fract(vSeed.mul(5.1)))), is(stuff, STUFF.hair)));
    return c.mul(rough.mul(0.16).add(hairs.mul(0.16)).add(fine.mul(0.17)).add(1));
  }) as unknown as (c: Vec3) => Vec3, true);
  // A lock is some hairs side by side, each as long as it grew, and thinner toward its end.
  const hair = vLock.x.mul(9), one = fract(sin(hair.floor().add(vLock.y.mul(57)).mul(12.9898)).mul(4375.8)), ends = one.mul(0.55).add(0.5), body = fract(hair).sub(0.5).abs().mul(2);
  material.maskNode = vLock.x.lessThan(-0.5).or(vPart.y.lessThan(STUFF.hair - 0.5)).or(vPart.z.lessThan(ends).and(body.lessThan(smoothstep(0.25, 1.05, vPart.z.div(ends)).mul(0.75).oneMinus().add(0.05))));
  material.sheen = 0.62;
  // A body that gallops has no frames behind it to even out a shadow's grain, which lay on its shaded side as bright specks: what is mostly shade is shade.
  const shaded = material.receivedShadowNode as unknown as (light: Vec3) => Vec3;
  material.receivedShadowNode = Fn(([light]: [Vec3]) => shaded(smoothstep(0.12, 0.92, light))) as unknown as () => Vec3;
  return material;
}
