// mobSenses.ts: how far off a mob thinks the player is. In all three directions, so height and depth are cover. How far up a blow reaches is each kind's own
// (game/mobArchetypes.ts): a pillar taller than the player keeps most of them out, and a step onto a rock does not.
import type { Point } from '../types/place.ts';
import { steadyEye } from '../combat/swingOrigin.ts';

/** How far a leaper springs, across and up. */
export const LEAP_RANGE = 6;

export function dist3D(dx: number, dy: number, dz: number) {
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Whether a mob notices one this far off. */
export function withinSense(dx: number, dy: number, dz: number, range: number) {
  return dist3D(dx, dy, dz) <= range;
}

/** Where mobs measure the player from: the body's steady eye, and not the camera, which bobs, shakes and stands behind the hero. The mind, the arrows and the
 *  combat stance all ask here, so they agree on who can reach whom. */
export function mobSensePoint<P extends Point>(body: Point, out: P): P {
  return steadyEye(body, out);
}
