// THE VILLAGE'S LAMPLIGHT: how its lanterns, windows and fire light what stands by them. On the houses and the flags it is painted (render/villageLaid.ts
// works out how much of it each corner has); on what grows or lies there of itself, the land, the grass, the flowers, the leaves, it is read from one small
// picture of the village seen from above, `lampOnGround`. Before that a lantern hung over blue grass, and only the stones under it were warm.
import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, Vector3 } from 'three';
import { Fn, If, abs, float, length, max, mix, sin, smoothstep, step, texture, time, uniform, vec2, vec3 } from 'three/tsl';
import type { Float, Tint, Vec2, Vec3 } from '../types/nodes.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { noonDark } from './eclipse.ts';
import { hearthGlowRef, hearthLight, villageLamps } from './hearthGlow.ts';
import { sunDirRef } from './mood.ts';
import { fall, type Lamp } from './lampFall.ts';

const LAMP = new Color('#FFB052');
const fireColour = uniform(hearthLight) as unknown as Tint;
const sunDir = uniform(new Vector3(0, 1, 0)).onFrameUpdate((_, n) => { n.value.copy(sunDirRef.current); });
/** How dark it is, 0 by day to 1 once the sun is down or the moon stands before it: what turns the night lights on. */
export const lampsNight = max(float(1).sub(smoothstep(-0.06, 0.16, sunDir.y)), noonDark);
/** The Hearth's flame, 0 cold to 1 full: how far its light lies on the village. */
export const hearthGlow = uniform(1).onFrameUpdate(() => hearthGlowRef.current);

const lampFront = uniform(999).onFrameUpdate(() => villageLamps.front), lampTo = uniform(1).onFrameUpdate(() => villageLamps.to);
/** How a village light burns at `at`, 0 to 1 (hearthGlow.ts); those of other places have nothing to do with the fire. */
export const burnsAt = (at: Vec2) => {
  const d = length(at.sub(vec2(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z)));
  return max(mix(lampTo, float(1).sub(lampTo), smoothstep(-1.2, 1.2, d.sub(lampFront))), step(90, d));
};
/** The light that falls where the lanterns give `lamp.x` and the fire `lamp.y`: times a thing's colour it is what one sees. */
export const lampLight = (lamp: Vec2, burns: Float) => {
  const flick = sin(time.mul(7.1)).mul(0.05).add(sin(time.mul(11.7)).mul(0.04)).add(1);
  return vec3(LAMP.r, LAMP.g, LAMP.b).mul(lamp.x).mul(lampsNight.mul(0.94).add(0.06)).mul(burns).add(fireColour.mul(lamp.y).mul(flick).mul(hearthGlow).mul(lampsNight.mul(0.8).add(0.2))) as unknown as Vec3;
};

/** The picture: this many texels a side, over this many metres about the middle of the world. */
const TEXELS = 128, WIDE_M = 80;
const fallen = new Uint16Array(TEXELS * TEXELS * 2);
const picture = new DataTexture(fallen, TEXELS, TEXELS, RGFormat, HalfFloatType);
picture.minFilter = picture.magFilter = LinearFilter;
picture.needsUpdate = true;
const top = uniform(0);
/** @internal What the picture holds, for its test. */
export const groundPicture = { data: fallen, texels: TEXELS, wide: WIDE_M };
/** The land's height is asked for this many metres apart. */
const COARSE_M = 4;

/** Paints it: what `lamps` and the fire give level ground that is as high as `ground` says; `up` is the village's own floor. With no lamps it is dark. */
export function paintLampGround(lamps: readonly Lamp[], fire: Lamp | null, ground: (x: number, z: number) => number, up: number) {
  const half = WIDE_M / 2, cell = WIDE_M / TEXELS, n = WIDE_M / COARSE_M + 1, given = new Float32Array(fallen.length);
  const high = lamps.length || fire ? Float32Array.from({ length: n * n }, (_, i) => ground((i % n) * COARSE_M - half, Math.floor(i / n) * COARSE_M - half)) : null;
  const level = (x: number, z: number) => {
    const u = (x + half) / COARSE_M, v = (z + half) / COARSE_M, i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), a = u - i, b = v - j, at = i + j * n;
    return (high![at]! * (1 - a) + high![at + 1]! * a) * (1 - b) + (high![at + n]! * (1 - a) + high![at + n + 1]! * a) * b;
  };
  const lay = (l: Lamp, k: 0 | 1) => {
    const to = (v: number) => Math.min(TEXELS - 2, Math.max(1, Math.round((v + half) / cell - 0.5))); // its edge stays dark, and so all that lies past it
    for (let j = to(l.p.z - l.reach); j <= to(l.p.z + l.reach); j++) for (let i = to(l.p.x - l.reach); i <= to(l.p.x + l.reach); i++) {
      const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half;
      given[(i + j * TEXELS) * 2 + k] += fall(l, x, level(x, z), z, 0, 1, 0);
    }
  };
  for (const l of lamps) lay(l, 0);
  if (fire) lay(fire, 1);
  for (let i = 0; i < given.length; i++) fallen[i] = DataUtils.toHalfFloat(given[i]!);
  top.value = up;
  picture.needsUpdate = true;
}

/** The lamplight on what stands at `p` of the world and is no part of a house, a little paler than on timber: on brown earth and green blades it was all
 *  rust. Nothing is read for it outside the village. */
export const lampOnGround = Fn(([p]: [Vec3]) => {
  const light = vec3(0).toVar();
  If(max(abs(p.x), abs(p.z)).lessThan(WIDE_M / 2), () => {
    // A crown over the lamps has them under it, and none in its top.
    light.assign(lampLight(texture(picture, p.xz.div(WIDE_M).add(0.5)).level(0).rg as unknown as Vec2, burnsAt(p.xz as unknown as Vec2) as unknown as Float).mul(vec3(0.95, 1.15, 1.8)).mul(smoothstep(8, 3, p.y.sub(top))));
  });
  return light;
});
