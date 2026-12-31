// WET STONE GIVES THE LAMPS BACK. In the rain the village's flags, sills and roofs go dark and shine, water stands in their low places with rings where
// drops fall, and by night every lantern and window lies in them as a long broken streak toward whoever looks, as it does in any wet street. No picture
// is drawn again for it: a wet point asks each of the nearest lamps how close to it the way it throws one's look back goes by. Built places
// (placeNodeMaterial.ts) and the ground between them (world/terrainNodeMaterial.ts) read it, and in dry weather nobody pays.
import { Color, Vector3, Vector4, type Camera } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, dot, exp, float, floor, fract, length, max, mix, normalize, reflect, sin, smoothstep, step, time, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import type { Float, Tint, Vec2, Vec3 } from '../types/nodes.ts';
import { countryNow } from './countryAir.ts';
import { nightAt, skyFrameRef, sunDirRef } from './mood.ts';
import { skyWeather } from './skyWeather.ts';

/** The most lamps a point asks. */
export const STREET = 10;
/** How far off a lamp can stand and still be seen in the ground, metres. */
const SEEN_M = 34;
const told = Array.from({ length: STREET }, () => new Vector4(0, -99, 0, 0)), lampAt = uniformArray<'vec4'>(told, 'vec4'), many = uniform(0, 'int');

export const wetness = uniform(0).onFrameUpdate(() => Math.max(skyWeather.wetness, countryNow.wet));
const falls = uniform(0).onFrameUpdate(() => skyWeather.rain);
/** Under a deck of cloud neither sun nor moon has a face, so nothing wet can mirror one: this is the least that a wet thing may scatter then. A street in the rain by
 *  night was one white sheet where the moon would have stood. */
export const veiled = uniform(0).onFrameUpdate(() => Math.min(1, skyWeather.deck * 1.2) * 0.58);

const _way = new Vector3(), _to = new Vector3();
export interface StreetLamp { p: Readonly<Vector3>; power: number }
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The nearest and brightest of `lamps` before `eye`'s lens, each as bright as `burns` says, 0 to 1; none by day or in the dry. One frame of it. */
export function streetLamps(lamps: readonly StreetLamp[], eye: Camera, burns: (lamp: StreetLamp) => number) {
  const dark = nightAt(sunDirRef.current.y);
  many.value = 0;
  if (dark < 0.02 || Math.max(skyWeather.wetness, countryNow.wet) < 0.02) return;
  eye.getWorldDirection(_way).setY(0).normalize();
  const near = lamps.map((lamp) => { _to.subVectors(lamp.p, eye.position); return { lamp, away: _to.length(), ahead: _to.dot(_way) }; }).filter(({ away, ahead }) => away < SEEN_M && ahead > 0.4 * away - 1.5);
  near.sort((a, b) => a.away / a.lamp.power - b.away / b.lamp.power).slice(0, STREET).forEach(({ lamp, away }, i) => told[i]!.set(lamp.p.x, lamp.p.y, lamp.p.z, lamp.power * burns(lamp) * dark * (1 - ease(SEEN_M * 0.7, SEEN_M, away))));
  many.value = Math.min(STREET, near.length);
}

/** What stands overhead under a deck is the grey of the cloud, and not the sky's own blue. */
const clouded = (c: Color) => { const k = Math.min(1, skyWeather.deck * 1.2), { skyHorizon: low } = skyFrameRef.current, y = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * 0.4 + (0.2126 * low.r + 0.7152 * low.g + 0.0722 * low.b) * 0.6; return c.setRGB(c.r + (y * 0.98 - c.r) * k * 0.85, c.g + (y - c.g) * k * 0.85, c.b + (y * 1.06 - c.b) * k * 0.85); };
const LAMP = vec3(1, 0.56, 0.18);
const horizon = uniform(new Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.skyHorizon)) as unknown as Tint, over = uniform(new Color()).onFrameUpdate((_, u) => clouded(u.value.copy(skyFrameRef.current.skyTop))) as unknown as Tint;
/** What a wet point at `p` that faces `n` (both of the world) throws back of the lamps, `still` 0 where a film lies on rough stone to 1 where water stands; and of the sky, where `sky` is 1. */
export const lampsInWet = Fn(([p, n, still, sky]: [Vec3, Vec3, Float, Float]) => {
  const look = normalize(p.sub(cameraPosition)).toVar(), back = reflect(look, n).toVar(), slant = max(dot(look, n).negate(), 0).oneMinus().toVar();
  const given = mix(horizon, over, smoothstep(0, 0.7, back.y)).mul(slant.pow(3).mul(1.5).add(0.12)).mul(sky).toVar();
  If(many.greaterThan(0), () => {
    const sum = float(0).toVar(), across = normalize(vec3(look.z.negate(), 0, look.x)).toVar(), smear = mix(float(0.5), float(0.15), still), tight = mix(float(0.06), float(0.02), still);
    Loop(many, ({ i }) => {
      const lamp = lampAt.element(i) as unknown as Node<'vec4'>, to = lamp.xyz.sub(p).toVar(), along = dot(to, back).toVar();
      If(along.greaterThan(0.05), () => {
        // Narrow across and long toward the eye: ground that is all small slopes smears a light along the way one looks, and faintly all the way to one's feet.
        const off = to.sub(back.mul(along)).toVar(), a = dot(off, across).toVar(), b = max(dot(off, off).sub(a.mul(a)), 0).sqrt(), wide = along.mul(tight).add(0.13), tall = along.mul(smear).add(0.22);
        sum.addAssign(exp(a.mul(a).div(wide.mul(wide)).add(b.div(tall)).negate()).mul(lamp.w).div(along.mul(0.16).add(1)));
      });
    });
    given.addAssign(LAMP.mul(sum).mul(slant.pow(2.5).mul(5).add(0.6)));
  });
  return given;
});

const chance = (q: Vec2, k: number) => fract(sin(dot(q, vec2(127.1, 311.7)).add(k)).mul(43758.5453));
/** The rings of the drops that fall on standing water at a world (x, z): how it leans there. */
export const rings = (xz: Vec2) => {
  let lean = vec2(0) as unknown as Vec2;
  for (const [size, rate, on] of [[0.46, 1.1, 0], [0.33, 1.45, 0.37]] as const) {
    const q = xz.div(size).add(on).toVar(), cell = floor(q).toVar(), t = time.mul(rate).add(chance(cell, 1)).toVar(), age = fract(t).toVar(), turn = floor(t), mid = vec2(chance(cell.add(turn), 2), chance(cell.add(turn), 5)).mul(0.5).add(0.25);
    const d = fract(q).sub(mid).toVar(), far = max(length(d), 0.001), past = far.sub(age.mul(0.25)).toVar();
    lean = lean.add(d.div(far).mul(sin(past.mul(75))).mul(smoothstep(0.075, 0.0, past.abs())).mul(age.oneMinus()).mul(step(chance(cell.add(turn), 9), falls.mul(1.3)))) as unknown as Vec2;
  }
  return lean.mul(0.35) as unknown as Vec2;
};
/** How wet a built thing is that faces up by `up`. */
export const wetBy = (up: Float) => wetness.mul(smoothstep(0.1, 0.5, up)) as unknown as Float;
