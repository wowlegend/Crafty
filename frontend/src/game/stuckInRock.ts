// stuckInRock.ts — the stuck-in-rock recovery: a body whose centre, or the point just above its lowest point, is inside
// solid ground, or whose capsule reaches into it sideways, is stood on the nearest clear spot, wherever it is
// (Components.jsx, on every frame in play, after the spawn branch).
//
// A chunk's trimesh is hollow (world/mesher.js closes each chunk), so a body that clipped into the ground (a chunk that
// landed round it, a drop onto ground still streaming in) touches no face from inside and falls through the rock until
// the back of a face stops it. Under most of the world that is the bottom face of the cells at y 0, under the void guard's
// line (spawnPlacement.js isVoidFall); over a cave it is the cave's ceiling, above the line, and the controller has no
// depenetration, so the player stayed in the rock (DECISIONS 2026-10-30 item 213: a cave ceiling between y 1.5 and 9
// under 1483 of 6400 columns within 40 m of the spawn). The void line handles a fall out of the world; this handles a
// body in the rock.
//
// The centre (and, when it is clear, the lowest point) is read from the trimeshes (formFit.js pointSolid: more faces
// looking up than down lie over it inside the ground; read at the body's own point, since the middle of its cell is under
// the ground for one who stands low on a slope, which took their speed away three times a second) once every STUCK_CHECK_SEC, and the body is moved only once every reading for
// STUCK_CONFIRM_SEC has been solid: a reading is of the colliders, which change between steps as chunks land and re-mesh,
// and a body truly in the rock is still in it three readings on. The spot is the load fit's search (formFit.js
// fitLoadedSpot, for the body's own shape): the nearest spot within a few decimetres whose cell is not solid and where the
// capsule is clear, else one within 1.4 m that a straight move through open cells reaches, else the top of the columns the
// capsule stands across, through the rock over it (`by: 'column'`, which the Player's warning names). Never the origin.
//
// Cost: a frame adds its step to a counter; ten times a second a reading casts a ray up the centre's cell, one cast per
// face above it, and in play, where that cell is clear, as many again up the lowest point's cell, then one capsule query
// against the trimeshes: two scans and a query a reading, each allocating Rapier's ray, hit and shape objects; the fit
// runs only when the body is moved.
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { fitLoadedSpot, pointSolid } from './formFit.ts';

/** Rapier's module, as useRapier() hands it over. */
type RapierApi = typeof Rapier;

export const STUCK_CHECK_SEC = 0.1;
export const STUCK_CONFIRM_SEC = 0.2;
const EPS = 1e-9; // a frame's steps summed in floating point fall a hair short of the second they add up to
// THE LOWEST POINT IS READ TOO. A capsule can reach into the rock with its centre in the air: a chunk border landing round
// a body sunk with its centre 0.05 m over the top face held it 0.4 m deep, at 60 and 120 Hz (the controller frees a body
// sunk inside one chunk's face, not one straddling two chunks' closed edges; tests/gates/stuck-in-rock-gates.test.jsx).
// So when the centre's cell reads clear, the cell just above the capsule's lowest point is read as well. A standing capsule
// keeps its lowest point the controller's offset (0.05 m) over its ground, so a reading 0.02 m above that point is in the
// open cell over the ground in play (the chaos gate's I7 counts a recovery of a body that never clipped).
const LOWEST_READ_UP = 0.02;
// THE CAPSULE ITSELF IS READ WHEN BOTH POINTS ARE CLEAR. A capsule reaching sideways into a column beside it, its centre and
// lowest point in the open, stayed 0.1 m in it for a whole second idle, inside one chunk and across a border, at 60 and 120
// Hz: the controller has no depenetration (tests/gates/player-placement-gates.test.jsx). A respawn stood the bull 0.12 m
// into a column beside it, and a column whose chunk had not answered when a body was stood beside it streams in round the
// body's side the same way (registry REVIEW:l13:sideways-reach-in-rock-unread). The controller keeps the capsule its
// offset (0.05 m) clear of every face, so a capsule shrunk by REACH_READ_TOL that still meets a terrain trimesh is that far
// into the rock. Only trimeshes count, as cellSolid's: a placed cell's stand-in, debris and the player are not terrain.
const REACH_READ_TOL = 0.01;
const UPRIGHT = { w: 1, x: 0, y: 0, z: 0 } as const;

function reachesIntoRock(world: Rapier.World, rapier: RapierApi, body: Rapier.RigidBody, c: Rapier.Collider, at: Point): boolean {
  const shape = new rapier.Capsule(c.halfHeight(), Math.max(0, c.radius() - REACH_READ_TOL));
  const terrain = (o: Rapier.Collider) => o.shapeType() === rapier.ShapeType.TriMesh;
  return !!world.intersectionWithShape(at, UPRIGHT, shape, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body, terrain);
}

/** The seconds since its last reading, and how long its readings have been solid (-1: the last one was not). */
export interface StuckWatch { sinceRead: number; solidFor: number }
export function makeStuckWatch(): StuckWatch {
  return { sinceRead: 0, solidFor: -1 };
}

/**
 * One Player frame in play. Returns the centre to stand the body at, and how the fit found it (`by`), once its centre,
 * its lowest point or its capsule's side has read in the rock for STUCK_CONFIRM_SEC, else null.
 *   watch      makeStuckWatch()'s state, kept per player
 *   body       the player's kinematic body; its collider(0) is the shape it has now (a beast form's too)
 *   stepSec    this frame's step
 *   probe      the ground probe (Terrain.jsx getMobGroundLevel), for the column-top fallback
 *   unindexed  the colliders made since the last world step (world/placedCellColliders.js), which queries cannot see yet:
 *              no reading is taken while there are any
 */
export function stuckInRock(watch: StuckWatch, world: Rapier.World, rapier: RapierApi, body: Rapier.RigidBody, stepSec: number, probe: (x: number, z: number) => number | null, unindexed: Rapier.Collider[] | undefined): (Point & { by: string }) | null {
  watch.sinceRead += stepSec;
  if (watch.sinceRead < STUCK_CHECK_SEC - EPS) return null;
  // A READING WAITS FOR THE WORLD STEP AFTER A COLLIDER IS MADE. A chunk's trimesh made since the last step is not in the
  // broad phase (world/placedCellColliders.js), so cellSolid's read misses it and a capsule wholly inside it touches none of
  // its faces: a body moved on that frame was stood inside rock that had just landed beside it, at 60 and 120 Hz
  // (tests/integration/stuck-in-rock-rapier.test.js; the static review of lane L13 part 2's round 2, its N3). The
  // reading is taken on the first frame with nothing unindexed; the next step clears the list.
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
