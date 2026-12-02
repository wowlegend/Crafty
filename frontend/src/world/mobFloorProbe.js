// mobFloorProbe.js — the two mob ground probes bound to a Rapier world: the column top (getMobGroundLevel: rain, spawns,
// chests, the AI height grids) and game/mobFloor.js's floor under a mover's feet (getMobFloor). Terrain.jsx registers both.
//
// A PROBE MUST SEE A CHUNK RE-MESHED SINCE THE LAST STEP. Rapier answers world.castRay from a broad-phase BVH that only a
// world step updates (rapier3d-compat 0.19.2). When a chunk re-meshes, React removes its old trimesh and makes the new one
// between steps, so until the next step the world's query has no ground in that chunk: the top read null there, and under
// a fresh roof (its cells' cuboids already indexed) the floor walk met the roof alone and called the column a wall. Every
// cast here also casts against each collider made since the last step (world/placedCellColliders.js `unindexed`) and takes
// the nearer hit, as the build ray does (world/buildRay.js). Gate: tests/gates/ground-probes-unindexed-gates.test.js.
import { columnFaces, floorInColumn } from '../game/mobFloor.js';

/**
 * The nearest hit's time of impact along `ray` within `maxToi`, from the world's query or from a collider made since the
 * last step, or null. The colliders listed are terrain (fixed), so the world's flags need not be re-applied to them;
 * `filter`, when given, still is. A collider removed since it was listed (a chunk re-meshed twice between steps) is skipped.
 */
function castToi(world, ray, maxToi, solid, flags, excludeBody, filter, unindexed) {
  const hit = world.castRay(ray, maxToi, solid, flags, undefined, undefined, excludeBody, filter);
  let best = hit ? hit.timeOfImpact : null;
  const extra = unindexed && unindexed();
  if (!extra || extra.length === 0) return best;
  for (const c of extra) {
    if (!c.isValid() || (filter && !filter(c))) continue;
    const toi = c.castRay(ray, best ?? maxToi, solid); // -1 on a miss
    if (toi >= 0 && (best === null || toi < best)) best = toi;
  }
  return best;
}

/**
 * (x, z) -> the height of the first solid surface down from y = 255 | null (nothing there). Dynamic bodies (block
 * debris) and the player's own body are not surfaces. One reusable Ray and filter: this is the hottest physics call in
 * the game (AI height grids, leg IK, weather particles, XP orbs and loot all read it).
 *   unindexed    () => the colliders made since the last step (placedCells.unindexed), or undefined
 *   playerBody   () => the player's rigid body, or undefined
 */
export function makeMobGroundProbe(rapier, world, unindexed, playerBody) {
  let playerHandle;
  const filter = (collider) => {
    if (playerHandle === undefined) return true;
    const parent = collider.parent();
    return !parent || parent.handle !== playerHandle;
  };
  const ray = new rapier.Ray({ x: 0, y: 255, z: 0 }, { x: 0, y: -1, z: 0 });
  return (x, z) => {
    const body = playerBody?.();
    playerHandle = body?.handle;
    // +0.1 so the ray does not fall exactly between voxel seams.
    ray.origin.x = x + 0.1;
    ray.origin.y = 255;
    ray.origin.z = z + 0.1;
    const toi = castToi(world, ray, 300, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, body, filter, unindexed);
    return toi === null ? null : 255 - toi;
  };
}

/**
 * (x, z, feet, clearance?, reach?) -> the floor under a mover at those feet | Infinity (the column is a wall to it) |
 * null (no data). `clearance` and `reach` default to a mob's; floorUnderPoint passes clearance 0 for a point, the
 * spawn check its own reach.
 *
 * Casts meet FIXED colliders only — the chunks' terrain trimeshes. The player capsule (kinematic) and flying
 * debris cuboids (dynamic) would each add a face the alternation does not expect and flip every gap below them.
 * `solid = false` so a cast starting inside a convex shape reports where it leaves it, like a trimesh does.
 * Same +0.1 seam jitter as the top-down probe, so both read the same column for the same (x, z).
 *   unindexed  () => the colliders made since the last step (placedCells.unindexed), or undefined
 */
export function makeMobFloorProbe(rapier, world, unindexed) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const onlyFixed = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  // ONE cast function for every query: the column's x/z are set on the shared ray before the walk.
  const castDown = (y) => {
    ray.origin.y = y;
    const toi = castToi(world, ray, y + 512, false, onlyFixed, undefined, undefined, unindexed);
    return toi === null ? null : y - toi;
  };
  return (x, z, feet, clearance, reach) => {
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    return floorInColumn(columnFaces(castDown, feet), feet, clearance, reach);
  };
}
