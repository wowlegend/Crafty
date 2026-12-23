// Locomotion math (S3-M5 part 2) — extracted PURE from the Player loop (player/stride.ts, player/footing.ts).
// The velocityY.current assignments stay in Player; these are the numbers. Pinned to the old literals.
import { asked, planarBasis, type MoveKeys } from './dodge.ts';
export const BASE_MOVE_SPEED = 14;     // horizontal speed before the form move-mult (10 -> 14 2026-06-18: travel felt slow, esp. to the far Blight-Heart — Kevin)
export const JUMP_VELOCITY = 12.0;     // grounded jump impulse before the form jump-mult
export const VAULT_VELOCITY = 8.5;     // the ledge-vault hop (form-INVARIANT)
export const GLUE_VELOCITY = -0.5;     // small downward force to stay glued to slopes/stairs
export const GRAVITY = -32.0;          // per-second gravity accel before the form gravity-mult
export const TERMINAL_VELOCITY = -50.0; // fall-speed clamp

// Camera-relative WASD move velocity {x, z, moving} — extracted byte-equivalent from the Player loop.
// The planar forward + perpendicular-side basis is dodge.planarBasis (the dodge's too: a walk and a dodge read one
// basis), combined by the move intents (forward = moveF-moveB, side = moveR-moveL), then normalized * speed.
// No input -> not moving (caller leaves desiredVel untouched). Pure: no THREE / store / refs.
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
