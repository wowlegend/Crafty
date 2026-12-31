// gameFeel.ts: how the player's walk speeds up and stops, and how late or early a jump may be pressed.
import type { Flat } from '../types/place.ts';

// Metres a second, a second. Stopping is quicker than starting: some weight at first, and no skating.
export const ACCEL_RATE = 60;
export const DECEL_RATE = 90;

/** Seconds: a jump still goes this long after the ledge, and one pressed this long before the landing goes then. */
const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;

/** One axis on its way to `desired`, never past it. */
function rampAxis(current: number, desired: number, delta: number) {
  const slowing = desired === 0 || (Math.sign(desired) === Math.sign(current) && Math.abs(desired) < Math.abs(current));
  const step = (slowing ? DECEL_RATE : ACCEL_RATE) * delta;
  const diff = desired - current;
  if (Math.abs(diff) <= step) return desired;
  return current + Math.sign(diff) * step;
}

/** Each axis by itself; a new object. */
export const rampVelocity = (current: Flat, desired: Flat, delta: number): Flat => ({ x: rampAxis(current.x, desired.x, delta), z: rampAxis(current.z, desired.z, delta) });

export const coyoteOk = (isGrounded: boolean, now: number, lastGroundedAt: number | null) => isGrounded || (lastGroundedAt !== null && now - lastGroundedAt <= COYOTE_TIME);

export const bufferOk = (lastPressAt: number | null, now: number) => lastPressAt !== null && now - lastPressAt <= JUMP_BUFFER;
