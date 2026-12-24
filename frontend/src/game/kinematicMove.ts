// kinematicMove.ts: the player's body is moved here and nowhere else. The world steps at a fixed 60 Hz, so on a faster screen some frames take no step,
// and a second target written before a step replaces the first: that frame's move would be lost. So what was given and not stepped yet
// (nextTranslation less translation) is swept again with this frame's own.
// The sweep cannot see a collider made since the last step: Rapier takes it into its queries only at the next one. Those come in as `unindexed`,
// and the move is cut where it would meet one.
import type { Collider, KinematicCharacterController, QueryFilterFlags, Ray, RigidBody, Vector3, World } from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { carryOf, rideDue, type Ride } from './movingGround.ts';

/** The gap the player's controller keeps to everything. */
export const CONTROLLER_OFFSET = 0.05;

const _d = { x: 0, y: 0, z: 0 };
const _still = { x: 0, y: 0, z: 0 };
const _carry = { x: 0, y: 0, z: 0 };
const UPRIGHT = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/**
 * Moves the body by `d`, metres, as far as it can go, and returns that. `filter` and `flags` are the controller's. `ride` is what carries the player
 * (game/movingGround.ts): its move is added, and is no part of what is returned. `coming`: how the body comes at a roof (letThrough).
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
 * A roof is air to whoever walks in under its edge, and solid to all others: between a floor and a roof's low edge the controller turned a move from one
 * to the other until nothing was left of it. It opens to a body on its feet and lower than the roof's lowest edge, and stays open while that is in it.
 * Whoever comes from the air lands on it. Where two roofs close in a corner it opens to one who is shut in there. Returns the open ones, or null.
 * Tried: solid only while travelling (a roll off a ledge still went in), and open to whoever overlaps it (a body that climbs a steep roof grazes it,
 * and fell through the ridge).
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
  // The body stays upright on a deck that tilts, so it is the middle of its round foot that is carried: that keeps its distance.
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
/** A teleport. Rapier moves a body's colliders only at a step, so after a bare setTranslation the next sweep would start from the old spot and push the
 *  player into rock. */
export function placeBody(world: PhysicsWorld, body: Pick<RigidBody, 'setTranslation'>, p: Point) {
  body.setTranslation(p, true);
  world.propagateModifiedBodyPositionsToColliders();
}

/** Cuts the movement `m` short of the first unindexed collider in its way. */
function cutAtUnindexed(kcc: KinematicCharacterController, collider: Collider, m: Vector3, unindexed: readonly Collider[]) {
  let toi = 1;
  for (const other of unindexed) {
    // One that has gone since (a chunk changed twice between steps) has no shape left.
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
