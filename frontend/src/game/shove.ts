// shove.ts: the shove a blow gives a mob: how far it goes, and the walls it stops at.

import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { STEP_UP, CLIMBERS, walkAgainstWalls } from './localPath.ts';
import type { FloorAt } from './mobFloor.ts';

/**
 * How far a knockback impulse carries, per unit of impulse: the displacement the old `impulse * delta * 4` gave at
 * 60 fps, now the SAME at any frame rate. The impulse is one-shot, spent by one frame, so scaling it by that frame's
 * delta made a shove twice as long at 30 fps and six blocks long on a 10 fps hitch (review #6, R7.4).
 */
export const KNOCKBACK_SHOVE_S = 4 / 60;

/**
 * Walk `pos` toward (tx, tz) through THE sub-step walk (localPath.walkAgainstWalls — with its slide), refusing any
 * column whose floor (game/mobFloor.js, seen from the mob's feet) is more than STEP_UP above the one it leaves, or
 * that has no floor it fits in (Infinity). The floor is probed once per COLUMN crossed, not per sub-step: an AoE on a
 * slow frame cast hundreds of rays (review #6, R7.5, R7.6).
 */
export function shoveAgainstWalls(pos: Point, tx: number, tz: number, floorAt: FloorAt) {
  const feet = pos.y - 0.5;
  // The floor it STANDS on is tracked from the feet, never re-probed at the point it is leaving: that point can sit
  // on a column seam (x + 0.1 whole) and read the neighbour's floor — a canopy read there made the canopy look level.
  // walkAgainstWalls takes every step canEnter allows, so `here` follows the walk exactly.
  let here = feet;
  // Each next column is asked from the floor the shove STANDS on (`here`), not from where it started: after a step
  // down, the old feet height can sit inside an overhang the mob now walks under (review #8, R9.5). Cached per column
  // AND height, on an exact key (the XOR hash it replaces never collided at shove scale — 0 in 1.8 M neighbourhood
  // keys, R9.8 — but a string costs nothing and leaves nothing to check).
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
  // And the floor it ended on (B1, bake-off 2026-10-27 = ultrareview U3). Writing only x/z left y at the ORIGINAL feet,
  // so the next ground snap (snapMob, one per worker reply) asked the new column from inside an overhang the shove had
  // just walked under, read a wall, and rewound the mob to the ledge it was knocked off. Unchanged when the walk never
  // changed floor; the snap still settles it.
  pos.y = here + 0.5;
}

/**
 * Drain pending knockback impulses.
 *
 * A SHOVE RESPECTS WALLS (review #5, R6.2/R6.8). A long frame makes one shove several blocks long, and it used to
 * land wherever it pointed — through a one-block wall onto the ground beyond, which the 15 Hz ground snap accepts
 * because it compares only where the mob ENDS. So when a ground probe is given, the shove is walked in sub-steps
 * under a cell and stops before the first column more than STEP_UP above the one it is leaving — the same rule
 * the AI's own moves obey (game/localPath.js). Climbers are shoved freely. The probe is the mob FLOOR probe
 * (game/mobFloor.js): the column top would call a tree canopy a wall and stop a shove under it (R7.1).
 *
 * There is no frame delta: the shove is a fixed distance, KNOCKBACK_SHOVE_S per unit of impulse (R7.4). Returns how
 * many it drained, so "nothing moved" can be told apart from "nothing was looked at".
 */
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
