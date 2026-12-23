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
import { LAND_ONLY } from './structureColliders.js';

/**
 * The nearest hit's time of impact along `ray` within `maxToi`, from the world's query or from a collider made since the
 * last step, or null. The colliders listed are terrain (fixed), so the world's flags and `excludeBody` need not be
 * re-applied to them. A collider removed since it was listed (a chunk re-meshed twice between steps) is skipped.
 */
function castToi(world, ray, maxToi, solid, flags, excludeBody, unindexed, groups) {
  const hit = world.castRay(ray, maxToi, solid, flags, groups, undefined, excludeBody);
  let best = hit ? hit.timeOfImpact : maxToi;
  for (const c of unindexed?.() ?? []) {
    // Collider.castRay answers -1 on a miss, and only a hit nearer than its max otherwise.
    const toi = c.isValid() ? c.castRay(ray, best, solid) : -1;
    if (toi >= 0) best = toi;
  }
  return best < maxToi ? best : null;
}

// A trimesh's triangle count, by collider: Rapier numbers a back-face hit past it.
const triangleCounts = new WeakMap();

/**
 * Whether a downward cast that met `collider` came from the air side of the face: a trimesh's triangle met from its
 * front (Rapier's featureId is the triangle's index, plus the mesh's triangle count for a back face, and the chunk
 * meshes wind every face toward the air; @dimforge/rapier3d-compat 0.19.2), any other shape from outside it.
 */
function enteringSolid(rapier, collider, featureId, origin) {
  if (collider.shapeType() !== rapier.ShapeType.TriMesh) return !collider.containsPoint(origin);
  let count = triangleCounts.get(collider);
  if (count === undefined) {
    count = collider.indices().length / 3;
    triangleCounts.set(collider, count);
  }
  return featureId < count;
}

/**
 * The nearest face along the downward `ray` within `maxToi`, from the world's query or a collider made since the last
 * step (as castToi), as `{ y, entering }` for game/mobFloor.js columnFaces, or null.
 */
function castFace(rapier, world, ray, maxToi, flags, unindexed) {
  const hit = world.castRayAndGetNormal(ray, maxToi, false, flags, LAND_ONLY);
  let best = hit ? hit.timeOfImpact : maxToi;
  let entering = hit ? enteringSolid(rapier, hit.collider, hit.featureId, ray.origin) : true;
  for (const c of unindexed?.() ?? []) {
    if (!c.isValid()) continue;
    const h = c.castRayAndGetNormal(ray, best, false);
    if (h && h.timeOfImpact >= 0 && h.timeOfImpact < best) {
      best = h.timeOfImpact;
      entering = enteringSolid(rapier, c, h.featureId, ray.origin);
    }
  }
  return best < maxToi ? { y: ray.origin.y - best, entering } : null;
}

/**
 * (x, z) -> the height of the first solid surface down from y = 255 | null (nothing there). Dynamic bodies (block
 * debris) and the player's own body, whatever its type, are not surfaces: the world's query excludes every collider of
 * the body it is handed. One reusable Ray: this is the hottest physics call in the game (AI height grids, leg IK, weather
 * particles, XP orbs and loot all read it).
 *   unindexed    () => the colliders made since the last step (placedCells.unindexed), or undefined
 *   playerBody   () => the player's rigid body, or undefined
 */
export function makeMobGroundProbe(rapier, world, unindexed, playerBody) {
  const ray = new rapier.Ray({ x: 0, y: 255, z: 0 }, { x: 0, y: -1, z: 0 });
  return (x, z) => {
    // +0.1 so the ray does not fall exactly between voxel seams.
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    const toi = castToi(world, ray, 300, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, playerBody?.(), unindexed, LAND_ONLY);
    return toi === null ? null : 255 - toi;
  };
}

/**
 * (x, z, feet, clearance?, reach?) -> the floor under a mover at those feet | Infinity (the column is a wall to it) |
 * null (no data). `clearance` and `reach` default to a mob's; floorUnderPoint passes clearance 0 for a point, the
 * spawn check its own reach.
 *
 * Casts meet the land's FIXED colliders only, never a building's (world/structureColliders.js): the chunks' terrain trimeshes. The player capsule (kinematic) and flying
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
    return castFace(rapier, world, ray, y + 512, onlyFixed, unindexed);
  };
  return (x, z, feet, clearance, reach) => {
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    return floorInColumn(columnFaces(castDown, feet), feet, clearance, reach);
  };
}

/**
 * (a, b) -> whether a fixed collider (terrain, a placed cell) lies on the segment from a to b ({x, y, z} each). An
 * enemy arrow is stopped by it (game/enemyProjectiles.js). `solid = true`, so a segment starting inside a placed cell's
 * cuboid is blocked at once; a trimesh is hollow, so one starting inside the ground is blocked where it leaves.
 *   unindexed  () => the colliders made since the last step (placedCells.unindexed), or undefined
 */
export function makeSegmentProbe(rapier, world, unindexed) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const onlyFixed = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  return (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-6)) return false;
    ray.origin.x = a.x; ray.origin.y = a.y; ray.origin.z = a.z;
    ray.dir.x = dx / len; ray.dir.y = dy / len; ray.dir.z = dz / len;
    return castToi(world, ray, len, true, onlyFixed, undefined, unindexed) !== null;
  };
}
