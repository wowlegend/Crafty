// stride.ts: where the player goes this frame. The walk, the roll, the saddle, the kite and the fight each say what they ask of the
// ground plane (`f.vx`, `f.vz`), in that order, and one sweep moves the body through what stands there.
import type Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { aheadOnScreen } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { addKick, hurtKick, localToWorldKick } from '../game/cameraKick.ts';
import { dodgeBurst, stanceWalk } from '../game/combatStance.ts';
import { dance, ownDance } from '../game/dances.ts';
import { cancelHeavy, isHeavyHeld } from '../game/heavyAttack.ts';
import { HAUL_OUT_S } from '../game/grounding.ts';
import { isNewHit } from '../game/hurtFeel.ts';
import { moveKinematic } from '../game/kinematicMove.ts';
import { moveVector } from '../game/locomotion.ts';
import { rideDue } from '../game/movingGround.ts';
import { SWIM_SPEED } from '../game/swim.ts';
import { isWorldPaused, worldNow } from '../game/worldClock.ts';
import { padHeld } from '../input/pad.ts';
import { takePress } from '../input/inputState.ts';
import { byFinger } from '../input/pointerLock.ts';
import { rideNow, rideSight, rodeInto, stepRide } from '../pets/ride.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { handsFull, travelPlayer } from '../travel/playerTravel.ts';
import { movedTravel } from '../travel/travel.ts';
import { landStands } from '../world/loadedChunks.ts';
import { borneTrip } from './borne.ts';
import { rollOn } from './dodge.ts';
import { unindexed } from './probe.ts';
import { slipRound } from './slip.ts';
import { STOPPED, type Frame, type Self } from './self.ts';
import { greatFrom, watch } from '../fight/watch.ts';

/** The ray that looks for a roof over who sits on a friend's shoulders, and whether they sat there in the last frame. */
let roof: Rapier.Ray | null = null, sat = false;
const NO_KEYS = Object.freeze({});
/** How long a walker is stopped before they climb what stops them, seconds. */
const BANK_S = 0.2;

/** The kite and the hook (travel/travel.ts): while one is out its velocity replaces the walk's and gravity's. As the dragon the player
 *  flies (powers/form.ts), with both put by. */
export function stepTrip(p: Self, f: Frame) {
  const { camera, travel, knockback } = p, { input, live, aboard } = f;
  const wings = aboard?.steering ? null : GameMethods.powers?.flies(camera.rotation.y, camera.rotation.x, live, f.swimming, f.bodyDt);
  const borne = borneTrip(f.body.nextTranslation(), f.bodyDt, () => takePress('kite') && live, travel, f.swimming, (from, up) => {
    const o = roof ||= new p.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    o.origin.x = from.x; o.origin.y = from.y; o.origin.z = from.z;
    return p.world.castRay(o, up, true, p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, f.body, p.others)?.timeOfImpact ?? up;
  });
  if (sat && !borne) p.velocityY = 0; // set down, they fall from rest
  sat = !!borne;
  f.trip = borne ?? (wings ? handsFull(travel, input) ?? { on: true, vel: wings } : aboard?.steering ? handsFull(travel, input) : travelPlayer(travel, {
    over: aboard?.over, dt: f.dt, grounded: f.grounded || f.swimming, face: f.waterFace, live, filmed: f.filmed, jumped: f.jumps, input, world: p.world, rapier: p.rapier, body: f.body, filter: p.others, camera, pos: f.at,
    vx: p.planar.x + knockback.x, vy: p.velocityY, vz: p.planar.z + knockback.z,
  }));
  if (f.trip) p.velocityY = f.trip.vel.y;
  if (f.trip?.on && aboard) { GameMethods.ship?.leave(); f.aboard = null; } // hauled or flown off her deck
}

/** A shove runs down like a spring let go. */
export function easeShove({ knockback }: Self, { bodyDt }: Frame) {
  for (const k of ['x', 'z'] as const) {
    knockback[k] *= Math.exp(-bodyDt * 8.0);
    if (Math.abs(knockback[k]) < 0.05) knockback[k] = 0;
  }
}

/** The way the keys ask for, by what the player sees, eased in and out. */
function walk(p: Self, f: Frame) {
  const way = new THREE.Vector3();
  p.camera.getWorldDirection(way);
  // A diver's stroke goes the way they look, so straight down leaves little of it along the ground.
  const along = f.diving && f.input.moveF ? Math.max(0.3, Math.hypot(way.x, way.z)) : 1;
  aheadOnScreen(way);
  const asked = moveVector(way.x, way.z, f.input, f.swimming ? f.speed * SWIM_SPEED * along : f.speed);
  // In a fight the stance clamps it first (game/combatStance.ts): nobody outwalks one that is joined.
  p.planar = stanceWalk(asked, f.stance, f.loco, f.walkMult, p.planar, f.bodyDt);
  f.vx = p.planar.x;
  f.vz = p.planar.z;
}

export function stepStride(p: Self, f: Frame) {
  const { dodge, camera } = p, { trip, at } = f;
  f.vx = f.vz = 0;
  if (dodge.isActive) rollOn(p, f);
  else if (f.live) walk(p, f);
  else p.planar = STOPPED; // the walk ends with the input: no run left over to finish when it comes back
  if (f.mounted && f.filmed) p.planar = STOPPED;
  else if (f.mounted && !dodge.isActive && !trip?.on) {
    camera.rotation.order = 'YXZ';
    const { heading } = rideNow(), sight = rideSight();
    const v = stepRide(f.live ? f.input : NO_KEYS, camera.rotation.y, f.bodyDt, landStands(at.x - Math.sin(heading) * sight, at.z - Math.cos(heading) * sight));
    const pace = f.swimming ? SWIM_SPEED : 1;
    f.vx = v.x * pace;
    f.vz = v.z * pace;
    p.planar = dodgeBurst(f.vx, f.vz);
  }
  if (trip?.on) {
    // A dodge in the air slips the kite sideways, with the roll's own moment of safety.
    const slip = dodge.isActive ? 0.5 : 0;
    f.vx = trip.vel.x + f.vx * slip;
    f.vz = trip.vel.z + f.vz * slip;
    p.planar = dodgeBurst(trip.vel.x, trip.vel.z); // folded, the flight's speed runs down as a dodge's does
  }
}

/** THE FIGHT (fight/playerFight.ts) says how much of the walk is left while a blow is thrown, and carries the body itself. */
export function stepFight(p: Self, f: Frame) {
  const { camera, travel } = p, { at, dt, live, mounted } = f, trip = f.trip && 'thrown' in f.trip ? null : f.trip;
  const fights = playerFight.able && !f.asBeast && !mounted && !trip?.on && !f.swimming && !f.aboard?.steering && !GameMethods.fishing?.out();
  playerFight.afoot(fights);
  playerFight.grounded = f.grounded; playerFight.shell = travel.ride.on; playerFight.rises = p.velocityY;
  playerFight.pool = f.swimming ? f.roomFace : null;
  playerFight.afloat = f.swimming; // a rider in the sea keeps the saddle: the mount swims
  playerFight.doing = (mounted && !trip?.on) || (trip && 'seated' in trip) ? 'ride' : f.swimming || (trip?.on && 'borne' in trip && trip.borne) || (p.swimsOver > 1.2 && !f.grounded && !trip?.on && !playerFight.me.move) ? 'swim' : trip?.on ? (('slung' in trip && trip.slung) || (travel.mode && travel.mode !== 'climb') ? 'hang' : 'climb') : ''; // with no mode, a ladder
  const { me } = playerFight, danced = ownDance();
  if (!danced) p.danced = false;
  else {
    // It lasts until they do anything else, or somebody does something to them.
    if (!fights || !f.grounded || Math.hypot(f.vx, f.vz) > 0.6 || me.move || me.reaction || me.guard.up || playerFight.deed && worldNow() - playerFight.deed.at < 300) {
      dance(null);
      if (!p.danced) useGameStore.getState().addNotification?.('dance.notHere', 'info');
      p.danced = false;
    } else { playerFight.doing = `dance.${danced}`; p.danced = true; }
  }
  // Eyes on the great one are asked for by a key, and stay on it as the beast, in the saddle, on the wing and at the wheel too.
  const looks = live && dt > 0, great = looks ? greatFrom(camera.position) : null;
  if (looks && watch.on) watch.step(camera.rotation, great, dt);
  if (!fights) return;
  playerFight.hand.charge(live && isHeavyHeld() && performance.now() - p.lastAttackTime > 240);
  if (live) playerFight.resumes(); else playerFight.hand.forget();
  const cap = f.body.collider(0), soles = at.y - (cap ? cap.halfHeight() + cap.radius() : 0.9) - 0.05;
  if (looks) {
    const eased = padHeld() !== null || byFinger(), foe = playerFight.foes.opponent();
    if (!watch.on) camera.rotation.y += p.follow.step(camera.rotation, foe ?? (eased ? great : null), eased, dt, f.input.moveF && !f.input.moveB, foe ? null : great?.who);
    if (watch.asks(camera.rotation, byFinger() ? null : great, dt)) useGameStore.getState().addNotification?.('notice.watch', 'quest', { vars: { key: 'L' } });
  }
  const step = playerFight.step(isWorldPaused() ? 0 : dt, { x: at.x, y: soles, z: at.z }, camera.rotation.y + Math.PI, camera.rotation.x, f.vx, f.vz,
    dt > 0 ? f.bodyDt / dt : 1); // what freezes the world, the dragon struck, holds the swing with it
  if (!p.dodge.isActive) {
    f.vx *= step.walk; f.vz *= step.walk;
    const { x, z } = playerFight.heldBy(f.vx, f.vz); // a roll goes through them
    f.vx += x; f.vz += z;
  }
  if (dt > 0) { f.vx += step.x / dt; f.vz += step.z / dt; }
}

/** A blow the player took throws the view, and breaks a heavy's charge unless the fight finds it too light to. It comes from the store, which knows no camera: its stamp is
 *  looked at, never subscribed to. */
export function feelHit(p: Self) {
  const hit = useGameStore.getState().lastHitDir;
  if (!hit || !isNewHit(p.seenHit, hit)) return;
  p.seenHit = hit.t;
  if (!playerFight.steadfast) cancelHeavy();
  if (playerFight.ready) return;
  const way = new THREE.Vector3();
  p.camera.getWorldDirection(way);
  addKick(p.kick, localToWorldKick(way.x, way.z, hurtKick(hit.angle)));
}

/**
 * The frame's one write to the body (game/kinematicMove.ts), which also sweeps a move given on a frame that took no world step. The
 * colliders made since the last world step are ones the sweep cannot see yet, so the move is cut at them.
 */
export function sweep(p: Self, f: Frame) {
  const { body, aboard, trip } = f, { ride } = p.travel;
  f.vx += p.knockback.x;
  f.vz += p.knockback.z;
  const move = { x: f.vx * f.bodyDt, y: p.velocityY * f.bodyDt, z: f.vz * f.bodyDt };
  const collider = body.collider(0);
  if (aboard) {
    const off = GameMethods.ship?.move(move, p.world, body);
    if (off) { p.knockback.x += off.x; p.knockback.z += off.z; } // over her side, with her way on
    return;
  }
  if (!collider || !p.controller) return;
  // It answers for this frame's move and any the last step has not taken yet, so both are asked for.
  const was = body.translation(), due = body.nextTranslation(), given = rideDue(ride, was, due);
  const asked = { x: move.x + due.x - was.x - given.x, y: move.y + due.y - was.y - given.y, z: move.z + due.z - was.z - given.z };
  const shut = p.shut.held(was, f.bodyDt, !trip?.on && Math.hypot(move.x, move.z) > 1e-4);
  const moved = moveKinematic(body, p.controller, collider, move, p.others, unindexed(), p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, ride, !f.grounded || trip?.on ? 'aloft' : shut ? 'shut in' : 'afoot');
  // Held up on their own feet by something narrow, they go round it.
  const want = Math.hypot(asked.x, asked.z);
  const walks = want > 1e-4 && f.live && !trip?.on && !p.dodge.isActive && !ride.on && Math.hypot(p.planar.x, p.planar.z) > 2;
  if (!walks || moved.x * asked.x + moved.z * asked.z >= want * want * 0.4) p.stopped = 0;
  else {
    const way = slipRound(p, collider.shape, was, asked.x / want, asked.z / want, f.nowSec), far = Math.hypot(move.x, move.z) * 0.8;
    // A bank too steep to walk up is climbed by whoever keeps at it, as out of the water; a cliff is not.
    if ((p.stopped += f.bodyDt) > BANK_S && f.grounded && !way) p.haulUntil = f.nowSec + HAUL_OUT_S;
    if (way) moveKinematic(body, p.controller, collider, { x: way.x * far, y: 0, z: way.z * far }, p.others, unindexed(), p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, ride, f.grounded ? 'afoot' : 'aloft');
  }
  if (trip?.on) movedTravel(p.travel, moved, asked, f.dt);
  else if (f.mounted && Math.hypot(asked.x, asked.z) > 1e-4) rodeInto(Math.min(1, Math.hypot(moved.x, moved.z) / Math.hypot(asked.x, asked.z)), f.bodyDt);
  // A ceiling ends the rise; without this the head stays against it until gravity has run the jump down.
  if (!trip?.on && p.velocityY > 0 && asked.y > 1e-4 && moved.y < asked.y * 0.3) p.velocityY = 0;
}
