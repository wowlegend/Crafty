// kinematicMove.ts — the player controller's one write to its kinematic body per frame (player/stride.ts).
//
// THE MOVE NOT YET STEPPED IS SWEPT AGAIN. @react-three/rapier 2.2.0's <Physics> steps the world on a fixed 1/60 s
// accumulator, so a frame shorter than the accumulator's remainder takes no world step at all, and
// setNextKinematicTranslation only names the position the NEXT step moves the body to. Written twice before a step, the
// second write replaced the first and that frame's move was lost: at 120 Hz every other frame takes no step and the
// player walked at half speed, while the mobs (stepped on accumulated time) walked at full speed; at 60 Hz, frame
// jitter alone lost a few percent (tests/integration/kinematic-move-rapier.test.js measures each against real Rapier).
//
// The move given but not yet stepped is nextTranslation() - translation(): Rapier makes the two equal after a step and
// after setTranslation (a teleport drops it). So the KCC sweeps that pending move plus this frame's, from where the
// collider still is, and the target is written from there: no move is lost, and the sweep that resolves collisions
// covers the whole path.
//
// THE SWEEP CANNOT SEE A COLLIDER MADE SINCE THE LAST STEP. The KCC queries Rapier's broad-phase BVH, which only a world
// step updates (rapier3d-compat 0.19.2 has no call that refreshes it), so a placed cell's cuboid or a chunk's rebuilt
// trimesh is passed through by the sweep until the next step (world/placedCellColliders.js). Those colliders come in as
// `unindexed`, and the swept movement is cut where the capsule would meet one, short of it by the controller's offset.

import type { Collider, KinematicCharacterController, QueryFilterFlags, Ray, RigidBody, Vector3, World } from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { carryOf, rideDue, type Ride } from './movingGround.ts';

/** The gap the player's controller keeps between its capsule and every collider (player/Player.tsx creates it with this). */
export const CONTROLLER_OFFSET = 0.05;

const _d = { x: 0, y: 0, z: 0 };
const _still = { x: 0, y: 0, z: 0 };
const _carry = { x: 0, y: 0, z: 0 };
const UPRIGHT = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/**
 * Sweep this frame's displacement `d` (plus any move not yet stepped) and set the body's next kinematic translation.
 *   body       the raw Rapier kinematic-position rigid body
 *   kcc        the KinematicCharacterController
 *   collider   the body's collider the KCC sweeps
 *   d          this frame's displacement {x, y, z}, metres
 *   filter     the KCC's filterPredicate
 *   unindexed  colliders created since the last world step, which the KCC's sweep does not see
 *   flags      the KCC's filterFlags (Rapier QueryFilterFlags): the player's controller passes EXCLUDE_DYNAMIC
 *   ride       what carries the player (game/movingGround.ts), with the Rapier world as `ride.world`: its move is added to
 *              theirs, and is no part of the movement returned
 *   coming     how the body comes at a roof (letThrough)
 * Returns the movement taken (the KCC's swept path from the body's current position, cut short at an unindexed collider).
 */
export function moveKinematic(body: RigidBody, kcc: KinematicCharacterController, collider: Collider, d: Point, filter: ((c: Collider) => boolean) | undefined = undefined, unindexed: readonly Collider[] | undefined = undefined, flags: QueryFilterFlags | undefined = undefined, ride: Ride | undefined = undefined, coming: Coming = 'afoot'): Vector3 {
  const at = body.translation();
  const next = body.nextTranslation();
  _d.x = d.x + next.x - at.x;
  _d.y = d.y + next.y - at.y;
  _d.z = d.z + next.z - at.z;
  if (ride) {
    // The ride's share of a move not yet stepped is given afresh below; a step taken since has spent it.
    const g = rideDue(ride, at, next);
    _d.x -= g.x; _d.y -= g.y; _d.z -= g.z;
    ride.given.x = ride.given.y = ride.given.z = 0;
  }
  const air = letThrough(collider, coming);
  kcc.computeColliderMovement(collider, _d, flags, undefined, air ? (c) => !air.has(c) && (!filter || filter(c)) : filter);
  const m = kcc.computedMovement();
  if (unindexed && unindexed.length > 0) cutAtUnindexed(kcc, collider, m, unindexed);
  const c = ride?.on ? carried(ride, ride.on, body, collider, at, m, filter, flags) : _still;
  // oxlint-disable-next-line crafty/never -- the one place that writes it
  body.setNextKinematicTranslation({ x: at.x + m.x + c.x, y: at.y + m.y + c.y, z: at.z + m.z + c.z });
  return m;
}

/** The trimeshes that are shells open below, as the village's roofs are, each with how high its lowest edge is: nobody under one is in the rock
 *  (formFit.ts). */
export const shells = new Map<Collider, number>();
/** What stands on the land and is none of it: the village and the old stones (world/structureColliders.ts). */
export const structures = new WeakSet<Collider>();
/** How a body comes at a roof: on its feet; from the air, with no floor under it or a way of travelling to carry it; or on its feet and walking for
 *  seconds without getting anywhere. */
export type Coming = 'afoot' | 'aloft' | 'shut in';
const LOW_M = 1.6; // a roof this near over the middle of a body is over its head
const _open = new Set<Collider>(), _over = { origin: { x: 0, y: 0, z: 0 } as Point, dir: { x: 0, y: 1, z: 0 } };

/**
 * A ROOF IS AIR TO WHOEVER WALKS IN UNDER ITS EDGE, AND SOLID TO ALL OTHERS. Between a floor and a roof's low edge the controller turned a move from one to
 * the other until nothing was left of it: heroes on the lodge's porch and on the counters of Bram's stall walked for eighty seconds and came nowhere
 * (tests/gates/never-held-gates.test.jsx). So it opens to one on their feet and lower than its lowest edge, and stays open for as long as they are in it.
 * Whoever comes from the air, on the hook's line, under a kite, in a leap or off another roof, lands on it or is stopped by it, and never ends up inside.
 * Where two roofs close in a corner it opens to one who is shut in there. The roofs that let `collider` through, or null.
 */
function letThrough(collider: Collider, coming: Coming): Set<Collider> | null {
  const at = _over.origin = collider.translation(), feet = at.y - collider.halfHeight() - collider.radius();
  for (const [roof, eaves] of shells) {
    if (!roof.isValid()) { shells.delete(roof); _open.delete(roof); }
    else if ((coming !== 'aloft' && feet < eaves) || (coming === 'shut in' && roof.castRay(_over as Ray, LOW_M, false) >= 0)) _open.add(roof);
    else if (_open.has(roof) && !roof.intersectsShape(collider.shape, at, UPRIGHT)) _open.delete(roof);
  }
  return _open.size ? _open : null;
}

/** The ride's move for a player who has moved `m` from `at`: the carrier's own, cut where anything else is in the way. */
function carried(ride: Ride, on: RigidBody, body: RigidBody, collider: Collider, at: Point, m: Point, filter?: (c: Collider) => boolean, flags?: QueryFilterFlags): Point {
  // The capsule stays upright on a deck that tilts, so what is carried is the middle of its round foot: that keeps its
  // distance to the deck, where the capsule's own middle would press the foot in or lift it off.
  const foot = collider.halfHeight();
  _d.x = at.x + m.x; _d.y = at.y + m.y - foot; _d.z = at.z + m.z;
  const c = carryOf(on, _d, _carry);
  _d.y += foot;
  const len = Math.hypot(c.x, c.y, c.z);
  if (len > 1e-5 && ride.world) {
    const own = on.handle;
    const hit = ride.world.castShape(_d, UPRIGHT, c, collider.shape, 0, 1, false, flags, undefined, undefined, body,
      (other) => other.parent()?.handle !== own && (!filter || filter(other)));
    if (hit && hit.time_of_impact < 1) {
      const keep = Math.max(0, hit.time_of_impact - CONTROLLER_OFFSET / len);
      c.x *= keep; c.y *= keep; c.z *= keep;
    }
  }
  ride.given.x = c.x; ride.given.y = c.y; ride.given.z = c.z;
  return c;
}

/** The part of Rapier's world a teleport needs. */
export type PhysicsWorld = Pick<World, 'propagateModifiedBodyPositionsToColliders'>;
/**
 * A teleport the controller's next sweep starts from: the body put at `p` and its collider with it. Rapier moves a body's
 * colliders only at a world step (rapier3d-compat 0.19.2; @react-three/rapier 2.2.0 never propagates), so after a bare
 * setTranslation a frame that took no step swept from the collider's old spot and wrote that movement onto the new one: a
 * load fitted clear of a tunnel's wall went back 0.4 m into its ceiling, and a respawn after a fall at 50 m/s went 0.12 m
 * into the ground (tests/gates/player-placement-gates.test.jsx). A move given on a frame that took no step is dropped
 * with it (at most one 120 Hz frame of walking).
 */
export function placeBody(world: PhysicsWorld, body: Pick<RigidBody, 'setTranslation'>, p: Point) {
  body.setTranslation(p, true);
  world.propagateModifiedBodyPositionsToColliders();
}

/** Shorten the movement `m` (in place) to stop the controller's offset short of the first unindexed collider it meets. */
function cutAtUnindexed(kcc: KinematicCharacterController, collider: Collider, m: Vector3, unindexed: readonly Collider[]) {
  let toi = 1;
  for (const other of unindexed) {
    // A collider removed since it was listed (a chunk re-meshed twice between steps) has no shape left to cast against.
    if (!other.isValid()) continue;
    const hit = collider.castCollider(m, other, _still, 0, 1, false);
    if (hit && hit.time_of_impact < toi) toi = hit.time_of_impact;
  }
  if (toi >= 1) return;
  const len = Math.hypot(m.x, m.y, m.z);
  const keep = len > 0 ? Math.max(0, toi - kcc.offset() / len) : 0;
  m.x *= keep;
  m.y *= keep;
  m.z *= keep;
}
