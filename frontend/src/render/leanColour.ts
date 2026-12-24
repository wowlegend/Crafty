// The picture in the making, in four bytes a point and not eight: three floats of 11, 11 and 10 bits. They step by a sixty-fourth
// (blue by a thirty-second), which a clear sky would show as bands, and a card may round them all down, which would tint what is
// written again and again. So each number is put on a step the format has, up or down by chance and by how near it is: the
// eye and the temporal chain see the average. What is kept from frame to frame stays in half floats: there the chance adds up.
import type { Texture } from 'three';
import { Fn, exp2, float, floor, fract, frameId, interleavedGradientNoise, log2, max, screenCoordinate, vec3 } from 'three/tsl';
import type { Vec3 } from '../types/nodes.ts';

/** `t`, a target's picture whose alpha nobody reads, from now on in four bytes. The card must offer `rg11b10ufloat-renderable`.
 *  Its three-side format stays a colour with alpha, or three's shaders would write none and nothing could be blended by it. */
export function lean<T extends Texture>(t: T): T {
  t.internalFormat = 'rg11b10ufloat' as never;
  return t;
}

/** The least number that still has every bit of its own. */
const LEAST = 2 ** -14;
export const scattered = Fn(([colour]: [Vec3]) => {
  const whole = max(colour, 0).toConst(), step = exp2(floor(log2(max(whole, LEAST)))).mul(vec3(1 / 64, 1 / 64, 1 / 32)).toConst();
  const chance = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))).toConst();
  return floor(whole.div(step).add(fract(vec3(chance, chance.add(0.37), chance.add(0.71))))).mul(step);
}) as unknown as (colour: Vec3) => Vec3;
