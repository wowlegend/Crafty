import type * as Rapier from '@dimforge/rapier3d-compat';

interface Point { x: number; y: number; z: number }

/** Past this many the sound is as dull as it gets. */
const MOST = 5;
/** A hit is on a surface: the next look starts this far beyond it, metres. */
const PAST_M = 0.15;

// Made on first use: Rapier has no Ray before its WebAssembly has loaded. One is enough, since the march never yields.
let ray: Rapier.Ray | null = null;

/**
 * How many faces of ground and wall a sound at `from` crosses to an ear `dist` metres off along the unit vector `dir`: two for a
 * hill, two for a block, going in and coming out. The player, and rubble in the air, muffle nothing.
 */
export function wallsBetween(rapier: Pick<typeof Rapier, 'Ray'>, world: Rapier.World, from: Point, dir: Point, dist: number, player?: Rapier.RigidBody | null): number {
  ray ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  const isWall = (collider: Rapier.Collider) => {
    if (collider.isSensor()) return false;
    const body = collider.parent();
    return !body || (body.handle !== player?.handle && body.isFixed());
  };
  let faces = 0;
  for (let at = PAST_M; faces < MOST && dist - at > 0.02;) {
    ray.origin.x = from.x + dir.x * at; ray.origin.y = from.y + dir.y * at; ray.origin.z = from.z + dir.z * at;
    ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
    // Not `solid`: from inside a block that answers at once, and one block counted as five.
    const hit = world.castRay(ray, dist - at, false, undefined, undefined, undefined, undefined, isWall);
    if (!hit) break;
    faces++;
    at += hit.timeOfImpact + PAST_M;
  }
  return faces;
}
