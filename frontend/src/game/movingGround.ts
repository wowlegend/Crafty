// movingGround.js — bodies that move and carry whoever stands on them: the giant's shell, a ship's deck. Pure of React; the
// Player loop (player/footing.ts) and its controller write (game/kinematicMove.js) use it.
//
// THE PLAYER'S OWN MOVE AND THE RIDE ARE TWO MOVES. Rapier moves a carrier and the player in the same world step, so the
// player's own move is swept against the carrier where it still is, and the carrier's move from that pose to its next is
// added to it, swept against everything but the carrier. Added before the sweep instead, a deck going down would stop its
// rider's ride at the deck, and one coming up would be walked into.
//
// A CARRIER IS A FIXED BODY, moved by setTranslation and setRotation once a frame, never a kinematic one: Rapier's character
// controller adds a kinematic body's last speed to whoever touches it, on the frames its contact is near enough, on top of
// the ride given here (a rider slid a metre a second round a turning deck). Its colliders stay where the last step left
// them until the next: that pose is `now`, read off its first collider, which sits at the body's own origin.
//
// A jump keeps the ride: the ground under a jump on a moving deck is the deck, so a jump straight up lands where it left.

import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';

export interface V3 { x: number; y: number; z: number }
interface Q4 extends V3 { w: number }
interface Carrier { body: RigidBody; step: ((dt: number) => void) | null }
/** One player's ride: what carries them, how long they have been off it, and the part of their pending move that was its. */
export interface Ride { on: RigidBody | null; air: number; given: V3; yaw: number | null; world?: World }

/** How long off its deck a rider is still carried, seconds: longer than any jump. */
const AIR_S = 1.5;
const carriers = new Map<number, Carrier>(); // by the rigid body's handle

/**
 * A fixed body that carries. `step(dt)` gives it its next pose; it runs once a frame, before the player moves, so the two
 * take the same world step. Returns the removal.
 */
export function addCarrier(body: RigidBody, step: Carrier['step'] = null): () => void {
  const c: Carrier = { body, step };
  carriers.set(body.handle, c);
  return () => { if (carriers.get(body.handle) === c) carriers.delete(body.handle); };
}

let steppedAt: number | null = null;
/** Move every carrier for the frame `stamp`, once whoever asks first: the player's loop, or the carrier's own when the player's returned early. */
export function stepCarriers(stamp: number, dt: number): void {
  if (stamp === steppedAt) return;
  steppedAt = stamp;
  for (const c of carriers.values()) c.step?.(dt);
}

/** The carrier a collider belongs to, or null. */
export function carrierOf(collider: Collider | null | undefined): RigidBody | null {
  if (!carriers.size) return null;
  const body = collider?.parent();
  return body ? carriers.get(body.handle)?.body ?? null : null;
}

/** Whether a thing moves about, whoever rides it: a deck, a shell, a ship's hull. No cell of the world stands in it. */
export const movesAbout = (collider: Collider | null | undefined): boolean => carrierOf(collider) !== null || collider?.parent()?.isKinematic() === true;

export const makeRide = (): Ride => ({ on: null, air: 0, given: { x: 0, y: 0, z: 0 }, yaw: null });

/** Off, at once: thrown, dead, teleported. */
export function leaveRide(ride: Ride): void { ride.on = null; ride.air = 0; ride.yaw = null; }

/** Hold to `body` whatever is under the feet: a hand on it carries as its deck does. */
export function holdRide(ride: Ride, body: RigidBody): void {
  if (ride.on !== body) ride.yaw = null;
  ride.on = body;
  ride.air = 0;
}

/** What the last sweep says of the ride: `ground` is the collider the player stands on, or null in the air. */
export function noteRide(ride: Ride, ground: Collider | null | undefined, dt: number): void {
  if (ride.on && !ride.on.isValid()) leaveRide(ride);
  if (ground) {
    const on = carrierOf(ground);
    if (on) holdRide(ride, on); else if (ride.on) leaveRide(ride);
  } else if (ride.on && (ride.air += dt) > AIR_S) leaveRide(ride);
}

const NONE: Readonly<V3> = Object.freeze({ x: 0, y: 0, z: 0 });
/** The part of the body's move not yet stepped (`at` to `next`) that was the ride's: none once a step has spent it. */
export function rideDue(ride: Ride, at: V3, next: V3): Readonly<V3> {
  return next.x !== at.x || next.y !== at.y || next.z !== at.z ? ride.given : NONE;
}

const yawOf = (q: Q4) => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));

/** How far the carrier's next pose turns the rider since the last frame that asked, radians. */
export function rideTurn(ride: Ride): number {
  if (!ride.on) return 0;
  const yaw = yawOf(ride.on.rotation());
  const was = ride.yaw;
  ride.yaw = yaw;
  return was === null ? 0 : Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was));
}

const rotate = <T extends V3>(q: Q4, v: Readonly<V3>, out: T): T => {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y, iy = q.w * v.y + q.z * v.x - q.x * v.z, iz = q.w * v.z + q.x * v.y - q.y * v.x, iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  out.x = ix * q.w - iw * q.x - iy * q.z + iz * q.y;
  out.y = iy * q.w - iw * q.y - iz * q.x + ix * q.z;
  out.z = iz * q.w - iw * q.z - ix * q.y + iy * q.x;
  return out;
};

/** A point of the carrier's own frame in the world, where its colliders are now, and back. */
export function fromBody(body: RigidBody, p: Readonly<V3>, out: V3 = { x: 0, y: 0, z: 0 }): V3 {
  const now = body.collider(0), t = now.translation();
  rotate(now.rotation(), p, out);
  out.x += t.x; out.y += t.y; out.z += t.z;
  return out;
}
export function toBody(body: RigidBody, p: Readonly<V3>, out: V3 = { x: 0, y: 0, z: 0 }): V3 {
  const now = body.collider(0), t = now.translation(), q = now.rotation();
  return rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: p.x - t.x, y: p.y - t.y, z: p.z - t.z }, out);
}
/** A direction of the carrier's frame in the world, and back. */
export const dirFromBody = (body: RigidBody, d: Readonly<V3>, out: V3 = { x: 0, y: 0, z: 0 }): V3 => rotate(body.collider(0).rotation(), d, out);
export function dirToBody(body: RigidBody, d: Readonly<V3>, out: V3 = { x: 0, y: 0, z: 0 }): V3 {
  const q = body.collider(0).rotation();
  return rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, d, out);
}

const _local = { x: 0, y: 0, z: 0 };
/** How far the carrier's move from its pose now to its next takes the point `p` with it, into `out`. */
export function carryOf(body: RigidBody, p: Readonly<V3>, out: V3): V3 {
  toBody(body, p, _local);
  const t = body.translation();
  rotate(body.rotation(), _local, out);
  out.x += t.x - p.x; out.y += t.y - p.y; out.z += t.z - p.z;
  return out;
}
