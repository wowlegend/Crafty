// swim.ts — a body in deep water, pure: it floats with its head out, never sinks past that on its own, and rides the
// water's face wherever the water goes. The Player loop asks it once a frame, in place of gravity, wherever something
// says where the water's face is (GameMethods.waterFace; missions/ fills it).

/** How far the feet hang under the water's face when the body floats, metres: the eye stands about three quarters of a metre over it,
 *  and a ledge level with the water is one step up (the controller's own step is 1.05). */
export const FLOAT_DEPTH = 0.8;
/** Shallower than this the feet are wading, and the ground and gravity have the body. */
const WADE_DEPTH = 0.55;
const RISE_MPS = 7;
const SINK_MPS = 5;
/** How fast the water takes hold of a fall, per second. */
const GRIP = 7;
export const SWIM_SPEED = 0.6;
const HOP_MPS = 7.4;

/** Whether a body whose feet are at `feetY` is held by water whose face is at `face`; standing in it up to the waist is not. */
export function isSwimming(feetY: number, face: number, grounded: boolean): boolean {
  if (!Number.isFinite(face)) return false;
  const depth = face - feetY;
  return grounded ? depth > FLOAT_DEPTH + 0.05 : depth > WADE_DEPTH;
}

/**
 * The body's next vertical speed in the water. A jump pressed at the face is a hop, high enough to climb a ledge a step
 * above it.
 */
export function swimVelocity(vy: number, feetY: number, face: number, jump: boolean, dt: number): number {
  const depth = face - feetY;
  if (jump && depth < FLOAT_DEPTH + 0.35) return HOP_MPS;
  const want = Math.max(-SINK_MPS, Math.min(RISE_MPS, (depth - FLOAT_DEPTH) * 6));
  return want + (vy - want) * Math.exp(-GRIP * dt);
}
