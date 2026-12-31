// footing.ts: what is under the player and what they do about it: ground, a deck that moves, water, a ledge, a jump, a fall.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { aheadOnScreen } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { bufferOk, coyoteOk } from '../game/gameFeel.ts';
import { HAUL_OUT_RAD, HAUL_OUT_S, MAX_SLOPE_CLIMB_RAD, groundUnder } from '../game/grounding.ts';
import { GLUE_VELOCITY, VAULT_VELOCITY, applyGravity, jumpVelocity, moveVector } from '../game/locomotion.ts';
import { noteRide, stepCarriers } from '../game/movingGround.ts';
import { deeds } from '../game/playerDeeds.ts';
import { divesNow, isDiving, isSwimming, openWaterVelocity, swimVelocity } from '../game/swim.ts';
import { isWorldFrozen, worldDelta } from '../game/worldClock.ts';
import { setIntent } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { foldTravel } from '../travel/travel.ts';
import { lawHere } from '../world/climate.ts';
import { PULL, SINKS, strokeAt } from '../world/law.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { sayHowToSwim } from '../world/openWater.ts';
import { openWaterAt } from './probe.ts';
import type { Frame, Self } from './self.ts';

/** A block's height. */
export const AUTOSTEP = [1.05, 0.2, true] as const;
const STROKE_S = 0.85;
const _look = new THREE.Vector3();

/**
 * The ground from the controller's last sweep, kept only where a walkable face bears the capsule (game/grounding.ts): the controller's own
 * flag counts a wall. On the ship it is her planks (ship/deck.ts), which move, and no sweep is made of them. Out of the water the player
 * hauls up a bank a walker could not climb, and keeps that grip till the ground is level enough.
 */
export function stepGround(p: Self, f: Frame) {
  const { body } = f, now = f.nowSec = performance.now() / 1000;
  const standsOn = (steepest: number) => (p.controller
    ? groundUnder(p.controller, p.world, body, body.collider(0), p.others, p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, steepest) : null);
  f.aboard = GameMethods.ship?.footing() ?? null;
  const under = f.aboard ? null : standsOn(MAX_SLOPE_CLIMB_RAD);
  const walkable = f.aboard ? f.aboard.grounded : under !== null;
  const hauling = !f.aboard && now < p.haulUntil;
  const ground = under ?? (hauling ? standsOn(HAUL_OUT_RAD) : null);
  const moved = worldDelta(f.raw);
  // Hanging from the hook, on a ladder, flying or in the water is no jam: only who is about nothing of the kind should be falling.
  const falls = !f.aboard && !walkable && ground === null && !p.dodge.isActive && p.velocityY < 0 && !p.wet.on && (playerFight.doing === '' || playerFight.doing === 'ride');
  f.grounded = p.wedge.held(f.at, moved, falls) || walkable || ground !== null;
  if (ground !== null && !walkable) p.haulUntil = now + HAUL_OUT_S;
  if (hauling !== p.hauls) {
    p.hauls = hauling;
    p.controller?.setMaxSlopeClimbAngle(hauling ? HAUL_OUT_RAD : MAX_SLOPE_CLIMB_RAD);
  }
  // Over a hole that is the way down (missions/tower/run.ts) nothing takes whoever ran there up its far side; a jump does as ever.
  const drops = !f.grounded && p.lastGroundedAt > 0 && !p.travel.mode && !!GameMethods.mission?.dropsAt(f.at);
  if (drops !== p.drops) {
    p.drops = drops;
    if (drops) p.controller?.disableAutostep(); else p.controller?.enableAutostep(...AUTOSTEP);
  }
  // What moves under the player moves first (game/movingGround.ts), and turns their view with it.
  const { ride } = p.travel;
  ride.world = p.world;
  noteRide(ride, ground, f.dt);
  stepCarriers(f.state.clock.elapsedTime, moved);

  deeds.grounded = f.grounded;
  deeds.firm = f.grounded && !f.aboard && !ride.on;
  deeds.dodging = p.dodge.isActive;
  GameMethods.powers?.dodging(p.dodge.isActive, p.dodge.direction);
  if (f.grounded) p.lastGroundedAt = now;
  if (deeds.firm) { const s = p.stood ??= { x: 0, y: 0, z: 0 }; s.x = f.at.x; s.y = f.at.y; s.z = f.at.z; }
}

/**
 * Deep water (game/swim.ts): the face the running mission says stands over this column, or else the sea's or a river's. The body's own
 * lower end is what the water holds, whatever shape it wears. Nobody dives in a mission's room, whose doors open to the height the water
 * is called to, nor from a saddle: a rider looks down at the water all the time.
 */
export function stepWater(p: Self, f: Frame) {
  const { at, body, nowSec: now } = f, { wet } = p;
  f.roomFace = GameMethods.mission?.waterFace(at.x, at.y, at.z) ?? null;
  const face = f.waterFace = f.roomFace ?? (f.aboard ? null : openWaterAt(p, at));
  const capsule = body.collider(0);
  f.feetY = at.y - (capsule ? capsule.halfHeight() + capsule.radius() : 0.9);
  // A wave over ground that stands clear of the resting sea (a pier, the ice) washes past and lifts nobody off it.
  f.swimming = face !== null && isSwimming(f.feetY, f.grounded && f.roomFace === null ? Math.min(face, SEA_LEVEL) : face, f.grounded, wet.on);
  f.dives = f.roomFace === null && !f.mounted;
  f.diving = f.swimming && f.dives && isDiving(f.feetY, face!);
  wet.on = f.swimming;
  if (!f.swimming) { wet.face = NaN; return; }
  const play = useGameStore.getState().playSpatialSound;
  if (now - wet.at > 1) { // a wave that sets the feet down for a moment is no second splash
    play?.('splash', [at.x, face!, at.z], 1, 14);
    wet.stroke = now;
    if (f.dives && f.live) sayHowToSwim();
  } else if (!f.diving && now - wet.stroke > STROKE_S && Math.hypot(p.planar.x, p.planar.z) > 2) {
    play?.('splash', [at.x, face!, at.z], 1.4, 0.35);
    wet.stroke = now;
  }
  wet.at = now;
  p.haulUntil = now + HAUL_OUT_S;
}

/** In the air and going at a ledge, whichever way that is on the screen, chest against it and nothing before the head: up and over. Every form
 *  does it alike. Under the kite and on the hook the way is the look's. */
export function climbLedge(p: Self, f: Frame) {
  const { at, body } = f;
  if (f.grounded || p.drops || f.aboard || !f.live || p.velocityY > 2.0 || !p.controller) return;
  const way = new THREE.Vector3();
  aheadOnScreen(p.camera.getWorldDirection(way));
  const goes = p.travel.mode ? { x: way.x, z: way.z, moving: f.input.moveF } : moveVector(way.x, way.z, f.input);
  if (!goes.moving) return;
  way.set(goes.x, 0, goes.z).normalize();
  const meets = (up: number, far: number) => p.world.castRay(new p.rapier.Ray({ x: at.x, y: at.y + up, z: at.z }, { x: way.x, y: 0, z: way.z }), far, true,
    p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body, p.others); // what moves by itself is no ledge
  if (!meets(-0.2, 0.8) || meets(0.8, 1.0)) return;
  p.velocityY = VAULT_VELOCITY;
  foldTravel(p.travel); // a kite flown at a ledge folds there and its player climbs up
  p.knockback.x = way.x * 3.5; // onto the top
  p.knockback.z = way.z * 3.5;
  useGameStore.getState().playSpatialSound?.('swing', at, 1.2, 10);
}

/**
 * Up or down: a jump, a swimmer's stroke, a power's push, the fall. A jump held on the ground goes on hopping, for the key's own repeat
 * raises the intent again; one pressed a moment too early or too late is forgiven (game/gameFeel.ts), never so as to jump in the air.
 */
export function stepRise(p: Self, f: Frame) {
  const { input, live, nowSec: now, bodyDt, waterFace, feetY } = f, rolls = p.dodge.isActive;
  const graced = p.velocityY <= 0.001 && coyoteOk(f.grounded, now, p.lastGroundedAt) && bufferOk(p.lastJumpPress, now);
  f.jumps = !f.swimming && live && !rolls && !(playerFight.ready && playerFight.lies) && ((f.grounded && input.jump) || graced);
  // A blow's own freeze holds the leap it gives until the body can move.
  const loft = isWorldFrozen() ? null : p.loft;
  if (loft !== null) p.loft = null;
  if (loft !== null && !f.swimming) {
    p.velocityY = loft;
    p.lastGroundedAt = 0;
  } else if (f.swimming && waterFace !== null) {
    const { wet } = p, hop = live && !rolls && input.jump;
    const gaze = live && input.moveF ? p.camera.getWorldDirection(_look).y : 0, wave = bodyDt > 0 && Number.isFinite(wet.face) ? (waterFace - wet.face) / bodyDt : 0;
    wet.face = waterFace;
    wet.dives = divesNow(wet.dives, feetY, waterFace, gaze);
    p.velocityY = f.dives ? openWaterVelocity(p.velocityY, feetY, waterFace, hop, gaze, bodyDt, wave, wet.dives) : swimVelocity(p.velocityY, feetY, waterFace, hop, bodyDt, wave);
    if (hop && !f.diving) { setIntent('jump', false); p.lastJumpPress = null; } // held under water, it is the way up
  } else if (f.jumps) {
    const eye = p.camera.position;
    p.velocityY = jumpVelocity(f.loco);
    useGameStore.getState().playSpatialSound?.('jump', [eye.x, eye.y, eye.z], 1, 6);
    // One press, one jump: the intent is spent, and both forgivenesses with it.
    setIntent('jump', false);
    p.lastJumpPress = null;
    p.lastGroundedAt = 0;
  } else if (f.grounded) {
    p.velocityY = GLUE_VELOCITY;
  } else {
    p.velocityY = applyGravity(p.velocityY, f.loco.gravityMult * (GameMethods.powers?.floats() ? 0.42 : 1) * PULL[lawHere()] * (useGameStore.getState().riftPowers?.pull ?? 1), bodyDt);
    p.swimsOver = 0;
    if (lawHere() === 'deep') {
      const { x, z } = f.at, over = p.swimsOver = Math.max(0, feetY - (useGameStore.getState().getMobGroundLevel?.(x, z) ?? feetY)), up = live && !rolls && input.jump ? strokeAt(over, p.velocityY) : 0;
      if (up > 0.5) { p.velocityY = up; setIntent('jump', false); p.lastJumpPress = null; useGameStore.getState().playSpatialSound?.('splash', [x, f.at.y, z], 1.5, 0.35); }
      p.velocityY = Math.max(p.velocityY, SINKS);
    }
    if (playerFight.drop) p.velocityY = Math.min(p.velocityY, -19); // a leap's blow drags its owner down
  }
}

/** The jump's press, kept a moment so that one a little early still counts on landing. Not one made in a panel, whose close would jump. */
export function noteJump(p: Self, { input, live, nowSec }: Frame) {
  if (input.jump && !p.prevJumpIntent && live) p.lastJumpPress = nowSec;
  p.prevJumpIntent = input.jump;
}
