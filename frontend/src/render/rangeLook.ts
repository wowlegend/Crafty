// What the sky's own things must know of the great range on the horizon (world/farRange.ts), which comes late and by itself: its
// picture, and how far it has faded in. The sun the shafts are cast from hides behind it.
import * as THREE from 'three';
import { asin, atan, clamp, float, fract, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { SMALL } from './sward/swardShaders.ts';

/** The band its pictures cover, degrees over the horizon. */
export const RANGE_LOW = -1, RANGE_HIGH = 21.5;
/** Its files, in the size that suits the device: render/fetchAhead.ts brings them before the first picture, as there is nothing in it that is seen from farther. */
export const rangeFile = (name: 'paint' | 'light' | 'seams') => `/range/${name}${SMALL ? '.small' : ''}.avif`;
/** Its colour, and in alpha how clear the air before it is: 0 is sky. Empty until it comes. */
export const rangePicture = texture(new THREE.Texture());
export const rangeHere = uniform(0);
/** How much of what lies behind it a texel of that alpha hides. */
export const rangeHides = (alpha: Float) => smoothstep(0.03, 0.33, alpha) as Float;

/** How much of the sky the range hides along `dir`. */
export function rangeOver(dir: Vec3): Float {
  const up = asin(clamp(dir.y, -1, 1)).mul(180 / Math.PI).sub(RANGE_LOW).div(RANGE_HIGH - RANGE_LOW);
  const seen = rangePicture.sample(vec2(fract(atan(dir.x, dir.z.negate()).div(Math.PI * 2)), float(1).sub(clamp(up, 0, 1)))).level(float(0)) as unknown as { a: Float };
  return rangeHides(seen.a).mul(rangeHere).mul(smoothstep(1, 0.99, up));
}
