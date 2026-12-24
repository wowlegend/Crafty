// locomotion.ts: how fast the player walks, jumps and falls, metres and seconds (player/stride.ts, player/footing.ts).
import { asked, planarBasis, type MoveKeys } from './dodge.ts';
/** Before a form's own multiplier. */
export const BASE_MOVE_SPEED = 14;
export const JUMP_VELOCITY = 12;
/** The hop over a ledge, the same in every form. */
export const VAULT_VELOCITY = 8.5;
/** A small push down that keeps the feet on slopes and stairs. */
export const GLUE_VELOCITY = -0.5;
export const GRAVITY = -32;
export const TERMINAL_VELOCITY = -50;

/** The walk the held keys ask for, along the view, across the ground. */
export function moveVector(camDirX: number, camDirZ: number, keys: MoveKeys = {}, speed = BASE_MOVE_SPEED) {
  const { fwdX, fwdZ, sideX, sideZ } = planarBasis(camDirX, camDirZ), { f, s } = asked(keys);
  const x = fwdX * f + sideX * s;
  const z = fwdZ * f + sideZ * s;
  const d2 = x * x + z * z;
  if (d2 <= 0) return { x: 0, z: 0, moving: false };
  const k = (keys.stick ? speed * Math.min(1, Math.sqrt(d2)) : speed) / Math.sqrt(d2); // a stick held half way walks
  return { x: x * k, z: z * k, moving: true };
}

export function moveSpeed(loco: { moveMult: number }) { return BASE_MOVE_SPEED * loco.moveMult; }
export function jumpVelocity(loco: { jumpMult: number }) { return JUMP_VELOCITY * loco.jumpMult; }
export function applyGravity(vy: number, gravityMult: number, delta: number) {
  const next = vy + GRAVITY * gravityMult * delta;
  return next < TERMINAL_VELOCITY ? TERMINAL_VELOCITY : next;
}
