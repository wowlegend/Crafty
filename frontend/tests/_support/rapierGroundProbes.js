// The ground asked of Rapier, one downward ray for each face of a column: what world/groundIndex.js reads off the meshes
// instead. The gates hold the index to these answers over the real worker's chunks (tests/gates/ground-index-gates.test.js).
import { floorInColumn } from '../../src/game/mobFloor.js';

const FEET_EPS = 0.1;
/** The most faces and casts one walk makes, and how far past a face the next cast starts, so it cannot meet it again. */
const MAX_FACES = 64, MAX_CASTS = 2 * MAX_FACES, STEP_PAST = 0.01;

/**
 * Collect the faces of one column from the sky down, stopping at the first TOP at or below the feet: the gap it
 * opens is the lowest that can matter. `castDown(y)` returns the first face below y, or null: its height, read as
 * alternating top, bottom, top, ...; or `{ y, entering }`, entering true for a face met from the air side (a top), and
 * such a face is skipped when it does not change the side the walk is on, for its own solid (`of`, a bit) and for all that
 * stands there. Of two faces on one plane it meets only one.
 * @returns {number[]} the faces, descending — cut at MAX_FACES (then every one lies above the feet, and the rule
 *   answers with a floor above or a wall)
 */
export function walkFaces(castDown, feet, sky = 255) {
  const faces = [];
  const p = feet + FEET_EPS;
  let y = sky, inside = 0;
  for (let casts = 0; faces.length < MAX_FACES && casts < MAX_CASTS; casts++) {
    const hit = castDown(y);
    if (hit === null) return faces;
    const at = typeof hit === 'number' ? hit : hit.y;
    const top = inside === 0, of = hit.of ?? 1; // in the air, the walk's next face is a top; in solid, a bottom
    inside = (typeof hit === 'number' ? top : hit.entering) ? inside | of : inside & ~of;
    if (top === (inside !== 0)) {
      faces.push(at);
      if (top && at <= p) return faces; // a TOP at or below the feet
    }
    y = at - STEP_PAST;
  }
  return faces;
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
  if (count === undefined) triangleCounts.set(collider, (count = collider.indices().length / 3));
  return featureId < count;
}

const fixedOnly = (rapier) => rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;

/** (x, z) -> the first fixed surface down from y = 255 | null, read at the index's own point (+0.1). */
export function raycastTop(rapier, world) {
  const ray = new rapier.Ray({ x: 0, y: 255, z: 0 }, { x: 0, y: -1, z: 0 });
  return (x, z) => {
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    const hit = world.castRay(ray, 300, true, fixedOnly(rapier));
    return hit ? 255 - hit.timeOfImpact : null;
  };
}

/** (x, z, feet, clearance?, reach?) -> the floor under a mover, as world/groundIndex.js floorAt answers it. `whose(collider, triangle)`: its kind of solid, a bit. */
export function raycastFloor(rapier, world, whose = () => 1) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const castDown = (y) => {
    ray.origin.y = y;
    const hit = world.castRayAndGetNormal(ray, y + 512, false, fixedOnly(rapier));
    return hit && { y: y - hit.timeOfImpact, entering: enteringSolid(rapier, hit.collider, hit.featureId, ray.origin), of: whose(hit.collider, hit.featureId) };
  };
  return (x, z, feet, clearance, reach) => {
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    return floorInColumn(walkFaces(castDown, feet), feet, clearance, reach);
  };
}
