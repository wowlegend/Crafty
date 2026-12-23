const STEP = 0.15; // how far past a face, or off the sound itself, the next look starts
const MOST = 5;

let ray = null; // made at the first use: the physics module is not there at import

/**
 * How many faces of the ground and of what is built on it stand between a sound at `from` and an ear `dist` metres away
 * along `dir` (unit), at most five. A block's thickness is two, whether its collider is a shell or a solid box. Nothing
 * that moves is a wall.
 */
export function wallsBetween(world, rapier, from, dir, dist) {
  ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
  const { ONLY_FIXED, EXCLUDE_SENSORS } = rapier.QueryFilterFlags;
  let walls = 0, at = STEP;
  while (walls < MOST && dist - at > 0.02) {
    ray.origin.x = from.x + dir.x * at; ray.origin.y = from.y + dir.y * at; ray.origin.z = from.z + dir.z * at;
    // Not `solid`: a ray that starts inside a box then runs to its far face, where solid stops it on the spot, and a wall a
    // block thick was five walls, a step at a time.
    const hit = world.castRay(ray, dist - at, false, ONLY_FIXED | EXCLUDE_SENSORS);
    if (!hit) break;
    walls += 1;
    at += hit.timeOfImpact + STEP;
  }
  return walls;
}
