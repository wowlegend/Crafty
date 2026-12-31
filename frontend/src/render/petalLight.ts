import { uniform, sin, float, max, min, mix, smoothstep, vec3 } from 'three/tsl';
import { LEAF_BY_NIGHT, nightAt, skyFrameRef, sunDirRef } from './mood.ts';
import { paleAt, windTime } from './windNode.ts';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';

// FLOWERS SHINE BY NIGHT. Once the sun is down the rivers of flowers (world/blooms.ts) give a light of their own, each kind its own colour, so
// that from a hill one sees rivers of light run through the dark land. It swells and sinks slowly along them, a gust carries it on,
// and round whoever wades through them, or where a blow strikes the ground, it flares up. Under a red moon they all but go out.

/** 0 by day to 1 once the sun is well down. */
export const petalNight = uniform(0).onRenderUpdate(() => nightAt(sunDirRef.current.y) * (1 - 0.85 * skyFrameRef.current.bloodMoon));
/** What is left of grass by night (mood.ts, whose `leaf` says it for the trees). */
export const grassByNight = uniform(1).onRenderUpdate(() => 1 - (1 - LEAF_BY_NIGHT) * nightAt(sunDirRef.current.y) * (1 - skyFrameRef.current.blood));
/** How much of its own colour a petal gives when all of it is up. */
export const PETAL_LIGHT = 1.7;
/** A petal's colour as light: deeper than it is by day, or by night a field of them is pink and lilac milk; and none of it plain red, which on blue land is
 *  spilled paint: a crimson flower gives rose and violet. A pale one gives what little hue it has, and no more light than the others: a bank of pale lilac burned
 *  out to white. */
export const petalHue = (c: Vec3): Vec3 => {
  const d = c.mul(c.add(0.22)), hue = vec3(d.x.mul(0.85), d.y.add(d.x.mul(0.035)), max(d.z, d.x.mul(0.27).add(d.z.mul(0.5))));
  const low = min(hue.x, min(hue.y, hue.z)), top = max(hue.x, max(hue.y, hue.z)), kept = hue.sub(low.mul(0.72)), most = max(kept.x, max(kept.y, kept.z));
  return mix(hue, kept.mul(float(0.6).div(max(most, 0.05))), smoothstep(0.22, 0.6, low.div(max(top, 0.01))).mul(smoothstep(0.1, 0.4, top))) as unknown as Vec3;
};
/** How far the light is up at a world (x, z), 0 to 1. The slow swell is the same sum in render/sward/swardShaders.ts. */
const upAt = (xz: Vec2): Float => {
  const swell = sin(xz.x.mul(0.047).add(xz.y.mul(0.071)).sub(windTime.mul(0.42)).add(sin(xz.y.mul(0.029).add(windTime.mul(0.13))).mul(2))).mul(0.5).add(0.5);
  return float(0.3).add(swell.mul(0.25)).add(paleAt(xz).mul(0.4)) as unknown as Float;
};
/** How many times its own colour a petal at a world (x, z) gives this moment: for flowers seen from so far off that they are the ground's colour. */
export const petalsGive = (xz: Vec2): Float => upAt(xz).mul(petalNight).mul(PETAL_LIGHT) as unknown as Float;
