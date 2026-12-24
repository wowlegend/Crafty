// shove.ts: the shove a blow gives a mob: how far it goes, and the walls it stops at.

import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { STEP_UP, CLIMBERS, walkAgainstWalls } from './localPath.ts';
import type { FloorAt } from './mobFloor.ts';

/** How far a knockback goes, metres a unit of it. The same whatever the frame took: it is spent in one, and by the frame's own time a hitch threw a mob
 *  six blocks. */
const KNOCKBACK_SHOVE_S = 4 / 60;

/** Walks `pos` toward (tx, tz), sliding along what it meets: no column is entered whose floor is more than STEP_UP over the one it leaves, or that has
 *  none. */
export function shoveAgainstWalls(pos: Point, tx: number, tz: number, floorAt: FloorAt) {
  // The floor it stands on follows the walk, for each next column is asked from there: after a step down, the height it started at can lie inside an
  // overhang it now walks under. Asked once a column, since each asking is a ray.
  let here = pos.y - 0.5;
  const seen = new Map<string, number | null>();
  const floor = (x: number, z: number): number | null => {
    const key = `${Math.floor(x + 0.1)},${Math.floor(z + 0.1)},${here}`;
    if (!seen.has(key)) seen.set(key, floorAt(x, z, here));
    return seen.get(key) ?? null;
  };
  const canEnter = (_fx: number, _fz: number, nx: number, nz: number) => {
    const next = floor(nx, nz);
    if (next === Infinity) return false;
    if (next != null && !Number.isNaN(next) && next - here > STEP_UP) return false;
    if (next != null && Number.isFinite(next)) here = next;
    return true;
  };
  const r = walkAgainstWalls(pos.x, pos.z, tx, tz, canEnter);
  pos.x = r.x; pos.z = r.z;
  // Left at its first height, it would be rewound to the ledge it was knocked off by the next ground snap.
  pos.y = here + 0.5;
}

/** Spends every pending knockback, stopped by walls as the mobs' own moves are; those that climb are not. */
export function drainKnockback(entities: Iterable<Mob> | null | undefined, floorAt: FloorAt | null = null) {
  let drained = 0;
  for (const e of entities || []) {
    if (!e || e.health <= 0 || e.isStatic || e.remote || !e.knockback) continue; // a remote mob's shove is its own browser's
    const tx = e.position.x + e.knockback[0] * KNOCKBACK_SHOVE_S;
    const tz = e.position.z + e.knockback[2] * KNOCKBACK_SHOVE_S;
    if (floorAt && !CLIMBERS.has(e.type)) shoveAgainstWalls(e.position, tx, tz, floorAt);
    else { e.position.x = tx; e.position.z = tz; }
    e.snapSync = true; // MobModel exact-copies this frame so the shove reads instant, not damped
    e.knockback = null;
    drained++;
  }
  return drained;
}
