// stuckInRock.ts: a body that is inside solid ground is stood on the nearest clear spot, wherever it is (player/place.ts, every frame in play).
//
// A chunk's mesh is hollow, so a body it closed round touches no face from inside and falls through the rock, and the controller never pushes one out. The
// body is read ten times a second, and moved only when every reading for STUCK_CONFIRM_SEC was solid: colliders come and go between steps, and one truly in
// the rock is still in it a moment later. Where it goes is the load's own search (formFit.ts fitLoadedSpot).
import type Rapier from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { pointSolid, fitLoadedSpot } from './formFit.ts';
import { shells } from './kinematicMove.ts';
import { carrierOf } from './movingGround.ts';

/** Rapier's module, as useRapier() hands it over. */
type RapierApi = typeof Rapier;

export const STUCK_CHECK_SEC = 0.1;
export const STUCK_CONFIRM_SEC = 0.2;
/** Frames' steps added up fall a hair short of the second they make. */
const EPS = 1e-9;
/** Besides the middle, the point this far over the lowest is read: a body can be sunk with its middle in the air. The controller keeps a standing one
 *  0.05 m over its ground, so this one is in the open for a body in play. */
const LOWEST_READ_UP = 0.02;
/** And the capsule itself, this much slimmer, for one that reaches into rock sideways. */
const REACH_READ_TOL = 0.01;
const UPRIGHT = { w: 1, x: 0, y: 0, z: 0 } as const;

function reachesIntoRock(world: Rapier.World, rapier: RapierApi, body: Rapier.RigidBody, c: Rapier.Collider, at: Point): boolean {
  const shape = new rapier.Capsule(c.halfHeight(), Math.max(0, c.radius() - REACH_READ_TOL));
  const terrain = (o: Rapier.Collider) => o.shapeType() === rapier.ShapeType.TriMesh && !carrierOf(o) && !shells.has(o);
  return !!world.intersectionWithShape(at, UPRIGHT, shape, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body, terrain);
}

/** The seconds since its last reading, and how long its readings have been solid (-1: the last one was not). */
export interface StuckWatch { sinceRead: number; solidFor: number }
export function makeStuckWatch(): StuckWatch {
  return { sinceRead: 0, solidFor: -1 };
}

/**
 * One frame. The place to stand the body at, once it has read in the rock for STUCK_CONFIRM_SEC, and how the search found it (`by`); else null. `probe` is the
 * ground probe; `unindexed` the colliders made since the last world step (world/placedCellColliders.ts).
 */
export function stuckInRock(watch: StuckWatch, world: Rapier.World, rapier: RapierApi, body: Rapier.RigidBody, stepSec: number, probe: (x: number, z: number) => number | null, unindexed: Rapier.Collider[] | undefined): (Point & { by: string }) | null {
  watch.sinceRead += stepSec;
  if (watch.sinceRead < STUCK_CHECK_SEC - EPS) return null;
  // Queries cannot see those, and a body moved now could be stood inside rock that has just landed: wait for the step that takes them in.
  if (unindexed && unindexed.length) return null;
  const since = watch.sinceRead;
  watch.sinceRead = 0;
  const at = body.translation();
  const c = body.collider(0);
  const lowest = at.y - c.halfHeight() - c.radius() + LOWEST_READ_UP;
  if (!pointSolid(world, rapier, at.x, at.y, at.z) && !pointSolid(world, rapier, at.x, lowest, at.z)
    && !reachesIntoRock(world, rapier, body, c, at)) {
    watch.solidFor = -1;
    return null;
  }
  watch.solidFor = watch.solidFor < 0 ? 0 : watch.solidFor + since;
  if (watch.solidFor < STUCK_CONFIRM_SEC - EPS) return null;
  watch.solidFor = -1;
  return fitLoadedSpot(world, rapier, body, at, probe, { unindexed, shape: { halfHeight: c.halfHeight(), radius: c.radius() } });
}
