// segmentProbe.ts: whether the terrain lies between two points: what stops an arrow. Rapier's own query misses a chunk that was meshed anew since the
// last step, so the colliders made since are asked each by itself (placedCellColliders.ts `unindexed`), as the build ray does.
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';

/** Whether solid ground lies between two points. */
export type Blocked = (a: Point, b: Point) => boolean;
/** The colliders made since the last world step (placedCells.unindexed). */
export type Unindexed = () => Iterable<RAPIER.Collider>;

/**
 * The nearest hit's time of impact along `ray` within `maxToi`, from the world's query or from a collider made since the
 * last step, or null. The colliders listed are terrain (fixed), so the world's flags need not be re-applied to them. A
 * collider removed since it was listed (a chunk re-meshed twice between steps) is skipped.
 */
function castToi(world: RAPIER.World, ray: RAPIER.Ray, maxToi: number, solid: boolean, flags: RAPIER.QueryFilterFlags, unindexed: Unindexed | null | undefined): number | null {
  const hit = world.castRay(ray, maxToi, solid, flags);
  let best = hit ? hit.timeOfImpact : maxToi;
  for (const c of unindexed?.() ?? []) {
    // Collider.castRay answers -1 on a miss, and only a hit nearer than its max otherwise.
    const toi = c.isValid() ? c.castRay(ray, best, solid) : -1;
    if (toi >= 0) best = toi;
  }
  return best < maxToi ? best : null;
}

/**
 * (a, b) -> whether a fixed collider lies on the segment between them. `solid`, so one that starts inside a placed cell is blocked at once; a
 * mesh is hollow, so one that starts inside the ground is blocked where it leaves it.
 */
export function makeSegmentProbe(rapier: typeof RAPIER, world: RAPIER.World, unindexed?: Unindexed | null): Blocked {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const onlyFixed = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  return (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-6)) return false;
    ray.origin.x = a.x; ray.origin.y = a.y; ray.origin.z = a.z;
    ray.dir.x = dx / len; ray.dir.y = dy / len; ray.dir.z = dz / len;
    return castToi(world, ray, len, true, onlyFixed, unindexed) !== null;
  };
}
