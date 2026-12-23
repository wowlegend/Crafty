// projectilePhysics.ts: where a spell in flight meets the ground (net/ui/FriendSpells.tsx).
import type { Point } from '../types/place.ts';
import { floorUnderPoint, type FloorAt, type TopAt } from './mobFloor.ts';

/**
 * Has a spell at `pos` reached the ground, or flown into solid? Within 0.5 of the floor of the air gap it is IN
 * (game/mobFloor.js) — not of the column top: under a tree or a roof the top is the canopy, and a spell cast
 * there burst 2 m from the caster, at the muzzle (QUEUE R7.9).
 */
export function projectileGrounded(pos: Point, getFloor: FloorAt | null | undefined, getTop: TopAt | null | undefined): boolean {
  const g = floorUnderPoint(getFloor, getTop, pos.x, pos.z, pos.y);
  return g !== null && !Number.isNaN(g) && pos.y <= g + 0.5;
}

/** Longest stretch of a spell's flight between two ground checks, in metres: under a block, so none is skipped. */
export const PROJECTILE_SUBSTEP = 0.5;

/**
 * Move a spell one frame along `vel`, checking `grounded(pos)` every PROJECTILE_SUBSTEP and stopping at the first
 * point that lands. The check used to run once, at the END of the frame's move: a 25 m/s fireball crosses 8 m in
 * a 3 fps frame, so on a slow device a spell flew THROUGH a thin wall, and out from under a roof before anything
 * looked (found while proving R7.9 in the running game: the frame rate hid the bug from its own test).
 * Mutates `pos`; returns whether it landed (then `pos` is the landing point).
 */
export function advanceProjectile(pos: Point, vel: Point, delta: number, grounded: (pos: Point) => boolean): boolean {
  const n = Math.max(1, Math.ceil((Math.hypot(vel.x, vel.y, vel.z) * delta) / PROJECTILE_SUBSTEP));
  const sx = (vel.x * delta) / n, sy = (vel.y * delta) / n, sz = (vel.z * delta) / n;
  for (let i = 0; i < n; i++) {
    pos.x += sx; pos.y += sy; pos.z += sz;
    if (grounded(pos)) return true;
  }
  return false;
}
