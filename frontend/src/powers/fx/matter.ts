// matter.ts: what powers throw about that is no light (solids.ts). The ice that frost puts up out of the ground. Flat and pale all over it was cut paper: it is deep blue at the foot and clear at the point, white
// where it cracked inside, bright along its edges, and it mirrors the sky.
import { DoubleSide } from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, abs, clamp, cos, attribute, bumpMap, cameraWorldMatrix, dot, float, fract, max, min, mix, normalView, normalize, positionGeometry, positionViewDirection, pow, reflect, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { grain, SPAN, cracks, fbm } from '../../render/grain.ts';
import { clock } from '../../render/molten.ts';
import { PREMULTIPLIED } from '../../render/hazardMarkMaterial.ts';
import { photograph } from '../../render/surface.ts';
import { skyAlong } from '../../render/waterNodes.ts';
import { hexLinear } from '../../world/farPalette.ts';
import type { Float, Vec3 } from '../../types/nodes.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));

/** `small`: of crystals shorter than a hand, by how far up their own length (uv y), with no snow at the foot. */
export function spikeIce(small = false) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, transparent: true });
  const own = varying(attribute<'float'>('aOwn', 'float')) as unknown as Float, side = uv().x.mul(6), up = (small ? uv().y : varying(positionGeometry.y)) as unknown as Float, n = normalView, v = positionViewDirection;
  const look = (x: Float, y: Float, k: number) => texture(grain(), vec2(x, y).add(own.mul(37)).mul(k).div(SPAN)).level(0).g;
  // What is inside moves behind what is outside as one walks by: a crack lies a hand deep.
  const inX = side.add(v.x.mul(-0.9)) as Float, inY = up.mul(5).add(v.y.mul(-0.9)) as Float;
  const edge = smoothstep(0.1, 0.02, min(fract(side), float(1).sub(fract(side)))).toVar();
  const crack = smoothstep(0.045, 0, look(inX.mul(0.5) as Float, inY.mul(0.35) as Float, 2.2).sub(0.5).abs()).mul(smoothstep(0.35, 0.6, look(inX, inY, 0.9))).toVar();
  const milk = smoothstep(0.45, 0.75, look(inX.mul(0.7) as Float, inY.mul(0.3) as Float, 1.3)).toVar(), snow = smoothstep(small ? 0.1 : 0.24, 0.02, up.add(look(side, up.mul(6) as Float, 3).sub(0.5).mul(0.2))).toVar();
  const body = mix(mix(c3('#0E4C8C'), c3('#4FB4E8'), smoothstep(0.05, 0.6, up)), c3('#C9F0FF'), smoothstep(0.55, 1.05, up).mul(0.75).add(milk.mul(0.35)).min(1));
  m.colorNode = vec4(mix(mix(body, c3('#F4FCFF'), crack.mul(0.8).add(edge.mul(0.5)).min(1)), c3('#F2F8FF'), snow), mix(mix(float(0.8), float(0.95), milk.add(crack).add(edge).min(1)), float(1), snow));
  m.roughnessNode = mix(mix(float(0.07), float(0.4), milk), float(0.9), snow);
  const rim = pow(float(1).sub(max(dot(n, v), 0)), 3).toVar(), back = normalize(cameraWorldMatrix.mul(vec4(reflect(v.negate(), n), 0)).xyz) as unknown as Vec3;
  m.emissiveNode = c3('#2A9BE8').mul(rim.mul(0.5).add(crack.mul(0.35)).add(edge.mul(0.3)).add(0.1)).add(skyAlong(back).mul(rim.mul(0.8).add(0.06))).mul(snow.oneMinus());
  m.name = 'powers ice';
  return m;
}

/** Stone torn out of the ground: the photograph of rock the caves are made of, laid on it from three sides, with the soil it came out of in its hollows. */
export function tornStone() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  const p = varying(positionGeometry, 'vTorn'), w = pow(abs(varying(attribute<'vec3'>('normal', 'vec3'), 'vTornWay')), vec3(4)).toVar(), sum = w.x.add(w.y).add(w.z);
  const from = (k: number) => [p.zy, p.xz, p.xy].map((q, i) => texture(photograph('rock.color', true), q.mul(k).add(i * 0.31)).rgb.mul([w.x, w.y, w.z][i]!.div(sum))).reduce((a, b) => a.add(b) as never).toVar();
  const near = from(1.1), broad = from(0.37), high = near.g.mul(0.7).add(broad.g.mul(0.5)).toVar();
  m.colorNode = mix(near.mul(near).mul(2.9).add(broad.mul(0.45)).mul(c3('#B9AA97')), c3('#4A3522').mul(near.g.mul(1.6).add(0.5)), smoothstep(0.44, 0.26, high).mul(0.75));
  m.normalNode = bumpMap(high, float(5));
  m.roughnessNode = float(0.97).sub(high.mul(0.25));
  m.name = 'powers stone';
  return m;
}

/** A wave that breaks over whoever stands before it (solids.ts breaker). The light comes through where it is thin, under the crest; foam is torn off the crest and hangs in strings down both its sides. */
export function breakingWater() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, transparent: true, side: DoubleSide });
  const at = uv(), x = at.x.mul(5.2), along = at.y, high = varying(positionGeometry.y.div(1.5), 'vHigh') as unknown as Float, n = normalView, v = positionViewDirection;
  const broad = fbm(vec2(x.mul(2.2), along.mul(5).sub(clock.mul(1.6)))).toVar(), fine = fbm(vec2(x.mul(9).add(broad.mul(3)), along.mul(17).sub(clock.mul(4.5)))).toVar(), drops = fbm(vec2(x.mul(26), along.mul(52).sub(clock.mul(13)))).toVar();
  const strings = cracks(fbm(vec2(x.mul(6).add(fine.mul(1.5)), along.mul(7).sub(clock.mul(2.6)).add(broad.mul(2)))), 9).mul(drops.add(0.35)).toVar();
  // The crest is between the back of it and the face: `along` from 0.36 to 0.66.
  const crest = smoothstep(0.3, 0.42, along.add(broad.sub(0.5).mul(0.24))).mul(smoothstep(0.76, 0.6, along.add(fine.sub(0.5).mul(0.24)))).toVar(), foot = smoothstep(0.2, 0.03, high.add(fine.sub(0.5).mul(0.2)));
  const foam = clamp(smoothstep(0.49, 0.58, fine.mul(0.5).add(drops.mul(0.3)).add(broad.mul(0.2)).add(crest.sub(0.5).mul(0.3))).mul(crest).add(strings.mul(smoothstep(0.1, 0.7, high)).mul(1.1)).add(foot.mul(smoothstep(0.35, 0.6, fine.add(foot.mul(0.2))))), 0, 1).toVar();
  // Torn to drops where it ends: at its foot, at both its sides, and where the crest hangs over.
  const ends = min(min(along, float(1).sub(along)).mul(9), min(at.x, float(1).sub(at.x)).mul(8)).toVar(), lip = smoothstep(0.045, 0, abs(along.sub(0.575).add(fine.sub(0.5).mul(0.06))));
  const whole = smoothstep(0.02, 0.16, ends.sub(fine.mul(0.6)).sub(drops.mul(0.5)).add(0.35)).mul(float(1).sub(lip.mul(smoothstep(0.44, 0.54, drops.mul(0.5).add(fine.mul(0.5))))));
  const thin = smoothstep(0.25, 0.85, high).toVar(), rim = pow(float(1).sub(abs(dot(n, v))), 4).toVar();
  const body = mix(c3('#06384F'), c3('#1FA3A8'), thin.mul(0.8).add(broad.mul(0.3)));
  m.colorNode = vec4(mix(body, c3('#F3FBFC').mul(drops.mul(0.55).add(0.6)), foam), mix(mix(float(0.9), float(0.74), thin), float(1), foam).mul(whole));
  m.normalNode = bumpMap(fine.mul(0.5).add(drops.mul(0.25)).add(foam.mul(0.4)), float(2.4));
  m.roughnessNode = mix(float(0.08), float(0.85), foam);
  const back = normalize(cameraWorldMatrix.mul(vec4(reflect(v.negate(), n), 0)).xyz) as unknown as Vec3;
  m.emissiveNode = c3('#17B7AE').mul(thin.mul(0.16).add(0.02)).add(skyAlong(back).mul(rim.mul(0.7).add(0.05))).mul(foam.oneMinus());
  m.alphaTest = 0.03; // water that is not there shines no more
  m.name = 'powers wave';
  return m;
}

/** The skin of a bubble: nothing in the middle, and at its edge the sky, in the colours of a film as thin as light, which run slowly down it. */
export function bubbleSkin() {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const n = normalView, v = positionViewDirection, rim = pow(float(1).sub(abs(dot(n, v))), 2.4).toVar(), p = positionGeometry;
    const swirl = fbm(vec2(p.x.mul(1.3).add(p.z), p.y.mul(1.6).add(clock.mul(0.16)))).toVar(), thick = swirl.mul(7).add(rim.mul(5)).add(p.y.mul(2.4));
    const hue = vec3(cos(thick), cos(thick.add(2.1)), cos(thick.add(4.2))).mul(0.5).add(0.5), back = normalize(cameraWorldMatrix.mul(vec4(reflect(v.negate(), n), 0)).xyz) as unknown as Vec3, sky = skyAlong(back).toVar();
    const glint = smoothstep(0.988, 0.997, dot(n, normalize(vec3(-0.5, 0.62, 0.6)))).add(smoothstep(0.994, 0.999, dot(n, normalize(vec3(0.46, -0.55, 0.7)))).mul(0.5)).mul(sin(clock.mul(1.3)).mul(0.1).add(0.9));
    return vec4(sky.mul(rim.mul(0.5).add(0.05)).add(hue.mul(sky.g.mul(0.7).add(0.12)).mul(rim.mul(0.75).add(0.06))).add(vec3(1.1).mul(glint).mul(sky.g.add(0.2))), rim.mul(0.35).add(0.03));
  })();
  m.name = 'powers bubble';
  return m;
}

/** A blade just forged under the ground: white hot at its foot and cooling as it goes up, scaled and hammered down its flats, ground bright along both edges. */
export function hotSteel() {
  const m = new MeshStandardNodeMaterial({ metalness: 0.55 });
  const at = uv(), out = abs(at.x), up = at.y, n = normalView, v = positionViewDirection;
  const scale = fbm(vec2(at.x.mul(2.2), up.mul(13))).toVar(), fine = fbm(vec2(at.x.mul(8), up.mul(50))).toVar(), ground = smoothstep(0.6, 0.66, out.add(scale.sub(0.5).mul(0.07))).toVar(), groove = smoothstep(0.2, 0.15, out).mul(smoothstep(0.8, 0.7, up)).toVar();
  const heat = smoothstep(0.62, -0.05, up.add(scale.sub(0.5).mul(0.35))).toVar(), back = normalize(cameraWorldMatrix.mul(vec4(reflect(v.negate(), n), 0)).xyz) as unknown as Vec3;
  m.colorNode = mix(mix(c3('#2B3038'), c3('#6E7885'), scale.mul(0.7).add(fine.mul(0.3))), c3('#B9C4D0'), ground).mul(groove.mul(0.55).oneMinus()).mul(heat.mul(0.9).oneMinus());
  m.roughnessNode = mix(fine.mul(0.35).add(0.4), float(0.2), ground);
  m.normalNode = bumpMap(scale.mul(0.6).add(fine.mul(0.4)).mul(ground.oneMinus()).add(groove.mul(-0.5)), float(1.8));
  const glow = mix(mix(c3('#7A0D02'), c3('#FF5A0A'), smoothstep(0.12, 0.5, heat)), c3('#FFD27A'), smoothstep(0.55, 1, heat));
  m.emissiveNode = glow.mul(heat.mul(heat).mul(2.4).mul(scale.mul(0.7).add(0.6))).add(skyAlong(back).mul(mix(float(0.1), float(0.42), ground)).mul(heat.oneMinus()));
  m.name = 'powers blade';
  return m;
}

/** A bomb of cast iron that can hardly hold what is in it: the light of it stands in every crack, and beats. */
export function ripeIron() {
  const m = new MeshStandardNodeMaterial({ metalness: 0.5 });
  const p = varying(positionGeometry, 'vBomb'), round = vec2(p.x.add(p.z.mul(0.6)).mul(5), p.y.sub(p.z.mul(0.5)).mul(5)), cast = fbm(round.mul(3)).toVar(), beat = sin(clock.mul(11)).mul(0.5).add(0.5);
  const crack = cracks(fbm(round.add(cast.mul(0.3))), 16).toVar(), cord = smoothstep(0.36, 0.42, p.y), lit = smoothstep(0.48, 0.53, p.y);
  m.colorNode = mix(mix(c3('#15171C'), c3('#3A3F49'), cast), c3('#8A6A42'), cord);
  m.roughnessNode = mix(cast.mul(0.4).add(0.3), float(0.9), cord);
  m.normalNode = bumpMap(cast.sub(crack.mul(0.6)), float(1.4));
  m.emissiveNode = mix(c3('#FF4A0A'), c3('#FFD07A'), crack.mul(beat)).mul(crack.mul(cord.oneMinus()).mul(beat.mul(2.2).add(0.8)).add(lit.mul(4)));
  m.name = 'powers bomb';
  return m;
}
