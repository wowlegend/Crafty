import { wrapAngle } from '../utils/maths.ts';
// ride.ts — riding: what replaces the walk while the player sits on something with legs. One rider, this browser's own
// player, so it is a module record and not the store's: the Player loop reads it every frame (player/stride.ts).
//
// A mount has weight. Its head comes round to where the player looks over time, less nimbly the faster it goes, and it
// needs a stretch to reach a gallop and another to stop. It jumps far. Everything a sword or a spell does, it does from
// the saddle.
import { cm, tellsWay } from '../net/ways.ts';

/** What each mount is like: its gallop, m/s, how high it seats the eye over the walking eye, m, its spring, and how
 *  far behind the eye it stands, so the neck and head run on ahead of the rider. */
export const MOUNTS = Object.freeze({
  mother: Object.freeze({ top: 25, eye: 2.35, jump: 1.5, back: 0.3 }),
  pup: Object.freeze({ top: 21, eye: 1.35, jump: 1.4, back: 0.2 }),
});
const GO = 15, BRAKE = 30, COAST = 11, BACK = -4;

export type MountKind = keyof typeof MOUNTS;
/** The walk's keys, those a mount answers to. */
interface RideKeys { moveF?: boolean; moveB?: boolean; moveL?: boolean; moveR?: boolean }
export interface Ride {
  on: MountKind | null;
  heading: number;
  speed: number;
  eye: number;
  vel: { x: number; z: number };
  loco: { moveMult: number; gravityMult: number; jumpMult: number } | null;
}

const ride: Ride = { on: null, heading: 0, speed: 0, eye: 0, vel: { x: 0, z: 0 }, loco: null };

const heard = new Set<() => void>();
/** Hear of every mounting and dismounting, for what draws one (PetScene.tsx). Answers the way to stop. */
export const onRide = (cb: () => void) => { heard.add(cb); return () => heard.delete(cb); };
/** The mount under the player, 'mother' or 'pup', or null on foot. */
export const riding = (): MountKind | null => ride.on;
/** The live record: heading (radians, 0 looks down -z, as the camera's yaw does), speed (m/s) and the eye's lift (m). */
export const rideNow = (): Readonly<Ride> => ride;
/** The movement multipliers a mount gives the Player loop, in the shape game/beasts.ts formLocomotion has, or null. */
export const rideLoco = () => (ride.on ? ride.loco : null);

export function mount(kind: MountKind, yaw: number) {
  ride.on = kind;
  ride.heading = yaw;
  ride.speed = 0;
  ride.loco = { moveMult: 1, gravityMult: 1, jumpMult: MOUNTS[kind].jump };
  heard.forEach((cb) => cb());
}
export function dismount() {
  if (!ride.on) return;
  ride.on = null;
  ride.speed = 0;
  heard.forEach((cb) => cb());
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What carries them is told to friends, who draw it under them (FriendHounds.tsx): which one, how high it seats them, and its heading. */
export const RIDDEN = ['mother', 'pup'] as const satisfies readonly MountKind[];
tellsWay('ride', () => (ride.on ? [RIDDEN.indexOf(ride.on), Math.round(ride.eye * 20) * 5, cm(wrap(ride.heading))] : null));

/** How far ahead of it, metres, a mount looks for its footing: what it needs to stop from the gallop it is at. */
export const rideSight = () => 3 + (ride.speed * ride.speed) / (2 * BRAKE);

/** One frame in the saddle: `input` is the walk's keys, `yaw` the camera's, `footing` whether there is ground rideSight()
 *  ahead: it outruns the land's streaming, and stops short of what has not come in. Answers the velocity along the ground, m/s. */
export function stepRide(input: RideKeys, yaw: number, dt: number, footing = true) {
  const { top } = MOUNTS[ride.on!];
  const go = !!input.moveF, back = !!input.moveB && !go;
  const lean = (input.moveL ? 1 : 0) - (input.moveR ? 1 : 0);
  // A side key alone walks it off that way; with a gallop on, it cuts across.
  const want = yaw + lean * (go ? 0.6 : 1.4);
  const moving = go || (lean !== 0 && !back);
  const rate = 4.2 - 2.2 * Math.min(1, Math.abs(ride.speed) / top);
  if (moving || Math.abs(ride.speed) > 0.5) ride.heading += Math.max(-rate * dt, Math.min(rate * dt, wrapAngle(want - ride.heading)));
  const to = back ? BACK : !footing ? 0 : go ? top : moving ? top * 0.45 : 0;
  const a = to > ride.speed ? GO : back || !footing || (moving && to < ride.speed) ? BRAKE : COAST;
  ride.speed += Math.max(-a * dt, Math.min(a * dt, to - ride.speed));
  ride.vel.x = -Math.sin(ride.heading) * ride.speed;
  ride.vel.z = -Math.cos(ride.heading) * ride.speed;
  return ride.vel;
}

/** What the sweep let through, as a share of what was asked: a mount that meets a wall stops trying to run through it. */
export function rodeInto(share: number, dt: number) {
  if (ride.on && share < 0.4) ride.speed *= Math.max(0, 1 - 6 * dt);
}

/** The eye's lift over a walker's, eased up into the saddle and down out of it, and never past `room` metres: under a
 *  low roof the rider ducks. */
export function rideEye(dt: number, room = Infinity) {
  const to = ride.on ? Math.min(MOUNTS[ride.on].eye, room) : 0;
  ride.eye += (to - ride.eye) * (1 - Math.exp(-7 * dt));
  if (ride.eye > room) ride.eye = Math.max(0, room);
  if (!to && ride.eye < 0.002) ride.eye = 0;
  return ride.eye;
}
