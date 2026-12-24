// stuffs.ts: what grows in a cave is made of (grow.ts): wet stone, fungi that shine from under their caps, the threads of glow-worms, and still
// black water that has all of that in it a second time.
//
// The light of a place is in the corners already, as the land's own is (world/caves/light.ts), so none of this asks for a lamp; the lamps there
// are, the hero's and the veins', light it as they light anything.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn, Loop, abs, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, dFdx, dFdy, dot, exp, float, floor, fract, length, max, mix, modelWorldMatrix, normalLocal, normalize, normalView, positionGeometry, positionLocal, positionView, positionViewDirection,
  pow, reflect, screenSize, sin, smoothstep, texture, time, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { opens } from '../seeThroughNode.ts';
import { photograph } from '../surface.ts';
import { eyeLight } from '../../world/caves/eyeLight.ts';
import { CAVE_DARK, CAVE_GLOW, CAVE_SUN } from '../../world/caves/look.ts';
import type { Triple } from '../../types/place.ts';
import { LIT_FULL, STARS, STAR_M, TONE_FULL } from './grow.ts';

/** How the light under the ground falls on a thing of this colour, and how much of the sky's own it is let have. */
function lightOf(m: MeshStandardNodeMaterial, colour: Node<'vec3'>, wet: number) {
  const tone = varying(attribute<'vec4'>('tone', 'vec4')), lit = varying(attribute<'vec4'>('lit', 'vec4')), ao = tone.w, sky = lit.w;
  const taken = uniform(1).onRenderUpdate(() => 1 / eyeLight.open), n = normalize(varying(normalLocal, 'vCaveWay'));
  const shone = lit.rgb.mul(LIT_FULL * CAVE_GLOW), edge = pow(clamp(float(1).sub(dot(normalView, positionViewDirection)), 0, 1), 3);
  m.colorNode = colour.mul(ao.mul(0.5).add(0.5));
  m.aoNode = ao.mul(sky).mul(taken);
  m.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(smoothstep(...CAVE_SUN, sky)).mul(taken)) as unknown as () => Node; // its types leave out the shadow it is handed
  return colour.mul(shone.add(vec3(...CAVE_DARK).mul(sky.oneMinus()).mul(n.y.mul(0.35).add(0.65)))).add(shone.mul(edge).mul(wet)).mul(ao);
}

/** A log, its bark laid along it whichever way it lies. */
export function timber() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'cave timber';
  const own = varying(attribute<'vec3'>('own', 'vec3')), sawn = smoothstep(0.9, 1, own.z), dice = fract(own.z.mul(2)), uv = own.xy.div(vec2(0.62, 0.8));
  const relief = texture(photograph('bark.normal', false), uv).xyz, photo = texture(photograph('bark.color', true), uv).rgb.mul(2);
  const x = dFdx(positionView), y = dFdy(positionView), a = dFdx(own.xy), b = dFdy(own.xy), turn = a.x.mul(b.y).sub(a.y.mul(b.x));
  // The ways round it and along it, from how the two run over the picture.
  const round = normalize(x.mul(b.y).sub(y.mul(a.y)).mul(turn.sign())), along = normalize(y.mul(a.x).sub(x.mul(b.x)).mul(turn.sign())), s = relief.xy.mul(2).sub(1).mul(sawn.oneMinus());
  m.normalNode = normalize(normalView.add(round.mul(s.x)).add(along.mul(s.y)));
  m.roughnessNode = float(0.78);
  m.emissiveNode = lightOf(m, mix(vec3(0.34, 0.25, 0.17).mul(photo), vec3(0.5, 0.36, 0.22).mul(photo.g.mul(0.4).add(0.6)), sawn).mul(dice.mul(0.3).add(0.85)), 0.12);
  return opens(m); // round the hero, where it stands between them and the lens
}

export function wetStone() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'cave stone';
  const p = varying(positionGeometry, 'vCaveAt'), n = normalize(varying(normalLocal, 'vCaveWay')), way = abs(n), side = way.x.greaterThan(way.z);
  // Read from the side it looks to most; its own colour hides where one side goes over into the other.
  const w = pow(way, vec3(4)).toVar(), sum = w.x.add(w.y).add(w.z), uv = [p.zy, p.xz, p.xy].map((q) => q.div(vec2(0.7, 0.55)));
  const relief = [0, 1, 2].map((k) => texture(photograph('rock.normal', false), uv[k]).xyz.toVar()), share = [w.x, w.y, w.z].map((q) => q.div(sum));
  const photo = texture(photograph('rock.color', true), side.select(p.zy, p.xy).div(vec2(0.7, 1.3))).g;
  const s = relief.map((r) => r.xy.mul(2).sub(1).mul(0.8));
  // The rings it grew by.
  const ring = cos(p.y.mul(120).add(photo.mul(26))).mul(0.12);
  const bent = vec3(n.x, s[0].y.add(n.y), s[0].x.add(n.z)).mul(share[0]).add(vec3(s[1].x.add(n.x), n.y, s[1].y.add(n.z)).mul(share[1])).add(vec3(s[2].x.add(n.x), s[2].y.add(n.y), n.z).mul(share[2])).add(vec3(0, ring, 0));
  const tone = varying(attribute<'vec4'>('tone', 'vec4')).rgb.mul(TONE_FULL), run = texture(photograph('rock.color', true), vec2(p.x.add(p.z).div(0.55), p.y.div(4.1))).g;
  const colour = tone.mul(photo.mul(photo).mul(2.2).add(0.5)).mul(smoothstep(0.38, 0.7, run).mul(0.45).add(0.78));
  m.normalNode = transformNormalToView(normalize(bent));
  m.roughnessNode = clamp(float(0.2).add(run.mul(0.7)).add(photo.mul(0.3)), 0.16, 0.8);
  m.emissiveNode = lightOf(m, colour, 0.2);
  return opens(m); // round the hero, where it stands between them and the lens
}

export function fungusFlesh(glow: Triple) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.42, side: THREE.DoubleSide });
  m.name = 'cave fungus';
  const own = varying(attribute<'vec3'>('own', 'vec3')), p = varying(positionGeometry, 'vCaveAt'), shine = vec3(...glow).div(Math.max(...glow));
  const out = clamp(own.y, 0, 1), cap = smoothstep(-0.02, 0.02, own.y), under = smoothstep(1.9, 2.1, own.y), radius = fract(own.y);
  const breath = sin(time.mul(0.9).add(p.x.mul(0.7)).add(p.z.mul(0.9))).mul(0.12).add(0.92);
  // Its light is in its gills. From over it, it comes through the flesh between them, most where the cap is thin at its rim, and in flecks.
  const line = cos(own.z.mul(Math.PI * 30)).mul(0.5).add(0.5), gills = cos(own.z.mul(Math.PI * 46)).mul(0.5).add(0.5), cell = p.mul(vec3(31, 27, 35));
  const flecks = smoothstep(0.62, 0.95, sin(cell.x.add(sin(cell.y).mul(1.3))).mul(sin(cell.z.add(sin(cell.x.mul(0.7)).mul(1.7)))).abs()).mul(out.oneMinus().mul(0.6).add(0.4)).mul(cap).mul(under.oneMinus());
  const flesh = mix(shine.mul(0.1).add(vec3(0.05, 0.035, 0.045)), shine.mul(0.2).add(vec3(0.16, 0.13, 0.12)), pow(out, 2));
  const colour = mix(mix(vec3(0.42, 0.4, 0.34), flesh, cap), vec3(0.5, 0.52, 0.48), under);
  const through = pow(out, 4).mul(0.5).add(pow(out, 1.4).mul(line).mul(0.14)).add(0.018), rim = smoothstep(0.93, 1, out).mul(0.35);
  const gleam = mix(mix(own.x.mul(0.8), through.add(rim), cap), radius.mul(0.35).add(0.4).mul(gills.mul(0.8).add(0.2)), under).add(flecks.mul(0.22)).mul(breath);
  m.emissiveNode = lightOf(m, colour, 0.25).add(mix(shine, vec3(1), gleam.mul(gleam).mul(0.35)).mul(gleam).mul(1.35));
  return opens(m); // round the hero, where it stands between them and the lens
}

/** Threads that hang from the roof, each with a small light at its root: `at` (3) and `like` (length, brightness, dice) of each. */
export function threadsMaterial(glow: Triple) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  m.name = 'glow-worms';
  const at = attribute<'vec3'>('at', 'vec3'), like = attribute<'vec3'>('like', 'vec3'), corner = attribute<'vec3'>('corner', 'vec3'); // across, down, and whether it is the light's own
  const eye = cameraPosition.sub(modelWorldMatrix.mul(vec4(at, 1)).xyz), far = max(length(eye), 0.2), point = far.mul(2).div((cameraProjectionMatrix.element(1) as unknown as Node<'vec4'>).y.mul(screenSize.y));
  const right = normalize(vec3(eye.z, 0, eye.x.negate())), up = normalize(vec3(eye.x.mul(eye.y).negate(), eye.x.mul(eye.x).add(eye.z.mul(eye.z)), eye.z.mul(eye.y).negate()));
  // Finer than a point of the picture it is drawn as wide as one, and pays for it in light.
  const thin = 0.0045, wide = max(point.mul(0.7), thin), ball = max(point.mul(2.8), 0.08), sway = sin(time.mul(0.6).add(like.z.mul(40))).mul(0.02).mul(corner.y);
  const thread = at.add(vec3(sway, corner.y.mul(like.x).negate(), sway.mul(0.6))).add(right.mul(corner.x.mul(wide)));
  const light = at.sub(vec3(0, 0.02, 0)).add(right.mul(corner.x.mul(ball))).add(up.mul(corner.y.mul(2).sub(1).mul(ball)));
  m.positionNode = mix(thread, light, corner.z);
  const v = varying(corner), k = varying(vec4(like, float(thin).div(wide).pow(0.7))), blue = mix(vec3(...glow).div(Math.max(...glow)), vec3(0.35, 0.75, 1), 0.45);
  const beads = smoothstep(0.55, 1, sin(v.y.mul(k.x).mul(95).add(k.z.mul(9))).mul(0.5).add(0.5)).mul(0.9).add(0.12).mul(v.x.abs().oneMinus()).mul(v.y.mul(0.55).oneMinus()).mul(k.w);
  const off = length(vec2(v.x, v.y.mul(2).sub(1))), star = exp(off.mul(off).mul(-16)).mul(2.6).add(exp(off.mul(off).mul(-3.4)).mul(0.12)).mul(smoothstep(1, 0.6, off));
  const breath = sin(time.mul(1.1).add(k.z.mul(60))).mul(0.18).add(0.9);
  m.colorNode = mix(blue.mul(beads).mul(0.8), mix(blue, vec3(1), exp(off.mul(-7)).mul(0.6)).mul(star), v.z).mul(k.y).mul(breath);
  return m;
}

/** What a pool mirrors: the lamps of its room, `most` of them. */
export const LAMPS = 10;
export interface Mirrored { at: THREE.Vector4[]; colour: THREE.Vector4[] }

/** `stars`: the glow-worms on the roof over it (grow.ts Pool). */
export function blackWater({ at, colour }: Mirrored, stars: THREE.Texture, roof: number, x0: number, z0: number, glow: Triple) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  m.name = 'cave water';
  const lamps = uniformArray(at, 'vec4'), hues = uniformArray(colour, 'vec4'), deep = varying(attribute<'float'>('deep', 'float'));
  const drawn = Fn(() => {
    const p = varying(positionLocal, 'vPool'), eye = varying(cameraPosition.sub(modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz)), away = normalize(p.sub(eye)).toVar();
    // Nearly still: a slow swell, and now and then a drop from the roof and its rings.
    const lean = vec2(cos(p.x.mul(1.9).add(time.mul(0.5)).add(p.z)), cos(p.z.mul(2.3).sub(time.mul(0.43)).add(p.x.mul(0.7)))).mul(0.006).toVar();
    for (const [size, speed] of [[1.7, 0.31], [2.9, 0.17]] as const) {
      const cell = floor(p.xz.div(size)), dice = fract(sin(dot(cell, vec2(12.9898, 78.233)).add(size)).mul(43758.5453)), turn = time.mul(speed).add(dice), age = fract(turn), again = fract(sin(floor(turn).mul(7.13).add(dice.mul(91))).mul(917.7));
      const off = p.xz.sub(cell.add(vec2(again, fract(again.mul(17.3))).mul(0.5).add(0.25)).mul(size)), d = length(off).toVar(), front = age.mul(size * 0.5), ring = sin(d.sub(front).mul(46)).mul(exp(abs(d.sub(front)).mul(-9))).mul(age.oneMinus().mul(age.oneMinus())).mul(smoothstep(size * 0.25, size * 0.1, d));
      lean.addAssign(off.div(max(d, 1e-3)).mul(ring).mul(0.1));
    }
    const n = normalize(vec3(lean.x, 1, lean.y)).toVar(), r = reflect(away, n).toVar(), facing = clamp(dot(away, n).negate(), 0, 1), glance = pow(facing.oneMinus(), 3.2).mul(0.9).add(0.1).toVar();
    const seen = vec3(0).toVar();
    Loop(LAMPS, ({ i }) => {
      const l = lamps.element(i) as unknown as Node<'vec4'>, hue = (hues.element(i) as unknown as Node<'vec4'>).rgb, to = l.xyz.sub(p).toVar(), far = length(to), c = max(dot(to.div(max(far, 1e-3)), r), 0).toVar(), tight = far.mul(9).add(12).div(l.w);
      seen.addAssign(hue.mul(pow(c, tight).mul(1.5).add(pow(c, 5).mul(0.09).div(far.mul(0.25).add(1)))));
    });
    const up = max(r.y, 0.05), hit = p.xz.add(r.xz.mul(float(roof).div(up))).sub(vec2(x0, z0)).div(STAR_M).toVar(), one = texture(stars, floor(hit).add(0.5).div(STARS)).level(0), off = length(fract(hit).sub(one.xy)).mul(STAR_M);
    const worm = exp(off.mul(off).mul(-420)).mul(one.z).mul(3).add(exp(off.mul(off).mul(-60)).mul(one.z).mul(0.25)).mul(smoothstep(0.05, 0.25, r.y)).mul(one.w);
    seen.addAssign(mix(vec3(...glow).div(Math.max(...glow)), vec3(0.5, 0.85, 1), 0.5).mul(worm));
    const colour3 = seen.mul(glance.mul(0.85).add(0.15)).add(vec3(...CAVE_DARK).mul(0.25)), shore = smoothstep(0, 0.045, deep);
    return vec4(colour3, clamp(glance.mul(0.5).add(0.38).add(smoothstep(0, 0.2, deep).mul(0.25)), 0, 0.96).mul(shore));
  })();
  m.colorNode = drawn.rgb;
  m.opacityNode = drawn.a;
  return m;
}
