// What the sky's own things must know of the great range on the horizon (world/farRange.ts), which comes late and by itself: its
// picture, and how far it has faded in. The sun the shafts are cast from hides behind it.
import * as THREE from 'three';
import { asin, atan, clamp, float, fract, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';

/** The band its pictures cover, degrees over the horizon. */
export const RANGE_LOW = -1, RANGE_HIGH = 21.5;
/** Its colour, and in alpha how clear the air before it is: 0 is sky. Empty until it comes. */
export const rangePicture = texture(new THREE.Texture());
export const rangeHere = uniform(0);
/** How much of what lies behind it a texel of that alpha hides. */
export const rangeHides = (alpha: Float) => smoothstep(0.03, 0.33, alpha) as Float;

/** How much sun reaches each spot of it at four hours of its day; how much of each hour the light of this frame is, and of the last or first sun; what that sun leaves on the
 *  peaks and from how high; the key light and the sky's. world/farRange.ts keeps them. */
export const rangeLit = texture(new THREE.Texture());
export const rangeLight = { hours: uniform(new THREE.Vector4()), last: uniform(new THREE.Vector4()), peak: uniform(new THREE.Color(0, 0, 0)), from: uniform(0), key: uniform(new THREE.Color()), sky: uniform(new THREE.Color()) };

/** How far up its band `dir` looks, and where in its pictures that is. */
export const bandAt = (dir: Vec3) => {
  const up = asin(clamp(dir.y, -1, 1)).mul(180 / Math.PI).sub(RANGE_LOW).div(RANGE_HIGH - RANGE_LOW);
  return { up, at: vec2(fract(atan(dir.x, dir.z.negate()).div(Math.PI * 2)), float(1).sub(clamp(up, 0, 1))) as unknown as Vec2 };
};
/** How much of the sky the range hides along `dir`. */
export function rangeOver(dir: Vec3): Float {
  const { up, at } = bandAt(dir), seen = rangePicture.sample(at).level(float(0)) as unknown as { a: Float };
  return rangeHides(seen.a).mul(rangeHere).mul(smoothstep(1, 0.99, up));
}
