import type { Point } from '../types/place.ts';

// swingOrigin.ts: where the player's swings and aim are measured from: the body, never the camera, which bobs, shakes and kicks. A dodge's shake once put it
// 2.4 m off the body, and the blow went by a brute that stood 2.2 m ahead.

/** The eye over the body's centre. The capsule is 1.8 m tall, so the eye is 1.62 m over the ground and a little under the top of the head: over the head it would
 *  be in the ceiling of every passage two blocks high. */
export const EYE_HEIGHT_M = 0.67;
/** The body's centre over the ground it stands on. */
export const BODY_OVER_FEET_M = 0.95;

/** The walk bob's amplitude: the camera follow adds up to this over or under the eye while the body walks on the
 *  ground (player/view.ts). A test that asks whether the view is back at the head allows this much, and no more. */
export const EYE_BOB_M = 0.06;

/** The cone apex over the body's centre: chest height, so a swing reaches a mob's body rather than over it. Set from the
 *  body, not the eye, so a change of eye height leaves melee reach where it is. */
export const SWING_APEX_OVER_BODY_M = 0.4;

/** The eye without bob, shake or kick, written into `out`, which is returned: the snare's aim. */
export function steadyEye<P extends Point>(body: Point, out: P): P {
  out.x = body.x;
  out.y = body.y + EYE_HEIGHT_M;
  out.z = body.z;
  return out;
}

/** The apex of the melee cone and the aim cone, written into `out`, which is returned. */
export function swingOrigin<P extends Point>(body: Point, out: P): P {
  out.x = body.x;
  out.y = body.y + SWING_APEX_OVER_BODY_M;
  out.z = body.z;
  return out;
}
