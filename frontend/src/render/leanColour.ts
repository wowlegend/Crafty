// A picture of the frame in four bytes a point and not eight: three floats of 11, 11 and 10 bits. They step by a sixty-fourth (blue
// by a thirty-second), which a clear sky would show as bands, and a card may round them all down. So each number is put on a
// step the format has, up or down by chance and by how near it is: the eye and the temporal chain see the average.
// Only for a picture that is written once a frame and whole. What things are blended into stays in half floats (a plume of smoke is
// a dozen faint layers, and each rounded down: it turned brown), and so does what is kept from frame to frame.
import { RGBFormat, UnsignedInt101111Type, type Texture } from 'three';
import { Fn, exp2, float, floor, fract, frameId, interleavedGradientNoise, log2, max, screenCoordinate, vec3 } from 'three/tsl';
import type { Vec3 } from '../types/nodes.ts';

/** `t`, a target's picture whose alpha nobody reads, from now on in four bytes. The card must offer `rg11b10ufloat-renderable`.
 *  Said in three's own words, so that three keeps its passes apart from those that draw in half floats: told to the card alone, the
 *  two had one pass between them, which was another at each turn, and every draw in it was worked out anew in every frame. */
export function lean<T extends Texture>(t: T): T {
  t.type = UnsignedInt101111Type;
  t.format = RGBFormat;
  return t;
}

/** The least number that still has every bit of its own. */
const LEAST = 2 ** -14;
export const scattered = Fn(([colour]: [Vec3]) => {
  const whole = max(colour, 0).toConst(), step = exp2(floor(log2(max(whole, LEAST)))).mul(vec3(1 / 64, 1 / 64, 1 / 32)).toConst();
  const chance = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))).toConst();
  return floor(whole.div(step).add(fract(vec3(chance, chance.add(0.37), chance.add(0.71))))).mul(step);
}) as unknown as (colour: Vec3) => Vec3;
