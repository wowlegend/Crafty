// segmentProbe.js — whether the terrain lies between two points, asked of the Rapier world (the enemy arrows' only query).
//
// A PROBE MUST SEE A CHUNK RE-MESHED SINCE THE LAST STEP. Rapier answers world.castRay from a broad-phase BVH that only a
// world step updates (rapier3d-compat 0.19.2). When a chunk re-meshes, React removes its old trimesh and makes the new one
// between steps, so until the next step the world's query has no ground in that chunk. The cast here also casts against
// each collider made since the last step (world/placedCellColliders.js `unindexed`) and takes the nearer hit, as the build
// ray does (world/buildRay.js).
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
 * (a, b) -> whether a fixed collider (terrain, a placed cell) lies on the segment from a to b ({x, y, z} each). An
 * enemy arrow is stopped by it (game/enemyProjectiles.ts). `solid = true`, so a segment starting inside a placed cell's
 * cuboid is blocked at once; a trimesh is hollow, so one starting inside the ground is blocked where it leaves.
 *   unindexed  () => the colliders made since the last step (placedCells.unindexed), or undefined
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
