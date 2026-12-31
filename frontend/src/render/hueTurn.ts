// hueTurn.ts: a colour turned round the greys on the card, as light as it was: the coat of a starlit creature (game/starlit.ts turned, which says why).
import { clamp, luminance, max, vec3 } from 'three/tsl';
import { EVEN } from '../game/starlit.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

/** `cos` and `sin` of the turn. */
export function hueTurned(rgb: Vec3, cos: Float, sin: Float): Vec3 {
  const grey = rgb.x.add(rgb.y).add(rgb.z).div(3).mul(cos.oneMinus());
  const o = max(rgb.mul(cos).add(vec3(rgb.z.sub(rgb.y), rgb.x.sub(rgb.z), rgb.y.sub(rgb.x)).mul(sin.mul(1 / Math.sqrt(3)))).add(grey), 0) as unknown as Vec3;
  return o.mul(clamp(luminance(rgb).div(max(luminance(o), 1e-4)), EVEN[0], EVEN[1]));
}
