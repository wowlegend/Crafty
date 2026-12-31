// view.ts: where the player's own eye goes at the end of their step: in the head, with what shakes it and leans it, or drawn back behind
// the beast. What stands the picture behind the hero is laid over this afterwards (film.ts, fight/fightView.ts).
import * as THREE from 'three';
import { EYE_BOB_M, EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { playerFight } from '../fight/playerFight.ts';
import { armourLook, gearSound } from '../game/armour.ts';
import { KICK_PROFILES, addKick, stepKick } from '../game/cameraKick.ts';
import { decayShake, shakeDir, shakeTrauma } from '../game/cameraShakeChannel.ts';
import { rideTurn } from '../game/movingGround.ts';
import { BOOM_AIM_Y, BOOM_DIST_M, BOOM_WALL_GAP_M, TRANSFORM_CAM_SEC, advanceTransformCam, heldBlend, heldPose, revealPullIn, sweepStart, transformCamEnvelope, transformCamPose } from '../game/transformCam.ts';
import { SHAKE_WEIGHT_MAX, shakeOffset } from '../game/trauma.ts';
import { MOUNTS } from '../pets/mounts.ts';
import { rideEye, riding } from '../pets/ride.ts';
import { isGiant } from '../powers/form.ts';
import { markFollowView } from '../render/followView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { ownHero } from '../game/heroes.ts';
import { stepOf, useOwnLook } from '../game/looks.ts';
import { GameMethods } from '../GameMethods.ts';
import { kickUp } from '../scatter/kickUp.ts';
import { viewFov, viewRoll } from '../travel/travel.ts';
import type { Point } from '../types/place.ts';
import { brushPast } from '../world/brush.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { UP, lensFloor, sweepCamera, sweepLens, treadsOn } from './probe.ts';
import type { Frame, Self } from './self.ts';

/** The held view's ease toward its boom, per second: fast enough that the boom reads as fixed to the beast. */
const HELD_DAMP_PER_S = 25;
const PITCH_MAX = Math.PI / 2 - 0.05;
const point = (): Point => ({ x: 0, y: 0, z: 0 });
// Scratch: the frame allocates nothing here.
const eye = point(), from = point(), to = point(), back = point(), flat = point(), fwd = point(), out = point();
const aim = new THREE.Vector3(), look = new THREE.Vector3();
const NONE = { x: 0, y: 0, z: 0 };

const strength = () => useGameStore.getState().juiceIntensity ?? 1;

/** The field of view opens with speed and with a fall. */
function widen({ camera, velocityY }: Self, { trip }: Frame, pace: number, motion: number) {
  const wide = trip?.on ? viewFov() : velocityY < -15 ? 85 : pace > 5 ? 75 + (pace - 5) * 1.5 : 75;
  camera.fov = THREE.MathUtils.lerp(camera.fov, 75 + (wide - 75) * motion, 0.1);
  camera.updateProjectionMatrix();
}

/** How low a heavy body's feet fall, as a share of the hero's own pitch: the two great beasts'; a mount's own is with it (pets/mounts.ts). */
const BEAST_FALLS: Readonly<Partial<Record<string, number>>> = { ice: 0.68, arcane: 0.6 };
/** A gallop is heard in pairs, the second foot this soon behind the first, seconds. */
const GALLOP_MPS = 9, GATHERED_S = 0.1;
/** With this much water over the feet a step is heard in that, metres. A jump comes down slower than JUMPS_MPS; faster lands heavier, and hardest at HARDEST_MPS. */
const ANKLE_M = 0.15, JUMPS_MPS = 14, HARDEST_MPS = 38;

/** Footsteps in stride, by what is underfoot and whose feet they are, and the thud and the dip of a landing. A giant's are its own (powers/titan.ts). */
function tread(p: Self, f: Frame, walks: boolean, pace: number) {
  const now = f.state.clock.elapsedTime, { x, y, z } = p.camera.position, play = isGiant() ? null : useGameStore.getState().playSpatialSound;
  const mount = riding(), low = mount ? MOUNTS[mount].falls : (f.asBeast && BEAST_FALLS[useGameStore.getState().activeBeastForm ?? '']) || 1, gallops = !!mount && pace > GALLOP_MPS;
  if (!low) return; // it floats
  const wades = walks && f.waterFace !== null && f.waterFace > f.feetY + ANKLE_M;
  const dust = (on: string, speed?: number) => { if (!wades) kickUp(f.at.x, f.feetY, f.at.z, on, speed, f.vx, f.vz); };
  const splash = (rate: number, reach: number) => play?.('splash', [f.at.x, f.waterFace!, f.at.z], rate, reach);
  const wait = gallops ? (p.gathered ? 0.24 : GATHERED_S) : low < 1 ? 0.4 : Math.max(0.28, 0.42 - pace * 0.01);
  if (walks && pace > 1.2 && now - p.lastStep > wait) {
    p.lastStep = now;
    p.gathered = !p.gathered;
    const on = treadsOn(p, f), light = low === 1 || (gallops && p.gathered);
    if (wades) splash(1.6 * low, 1.2); else play?.(light ? `footstep:${on}` : `land:${on}`, [x, y, z], low, 5);
    const gear = mount || f.asBeast ? null : gearSound(armourLook(useGameStore.getState().equipment));
    if (gear) play?.(`gear:${gear}`, [x, y, z], pace > 5 ? 1.06 : 0.96, 5);
    if (pace > 5) dust(on);
    if (!wades && !f.aboard && !f.asBeast) GameMethods.scatter?.steps.tread(stepOf(useOwnLook.getState().look, ownHero().id), f.at.x, f.feetY, f.at.z, f.vx, f.vz, p.gathered);
  }
  if (walks && !p.prevGrounded) {
    const on = treadsOn(p, f), hard = THREE.MathUtils.clamp((-p.fell - JUMPS_MPS) / (HARDEST_MPS - JUMPS_MPS), 0, 1);
    if (wades) splash(1.1, 4); else play?.(`land:${on}`, [x, y, z], (low < 1 ? low * 0.85 : 1) * (1 - 0.3 * hard), 8);
    p.lastStep = now;
    if (playerFight.me.move?.clip !== 'fall') dust(on, -p.fell); // a leap's blow throws up its own
    addKick(p.kick, [0, KICK_PROFILES.land[1] * (1 + 1.5 * hard), 0]);
  }
  brushPast(f.at.x, f.feetY, f.at.z, f.vx, f.vz);
  p.fell = f.grounded || f.swimming ? 0 : p.velocityY;
  p.prevGrounded = f.grounded;
}

/** What the game's shakes do to the eye this frame. On foot the fight's own springs carry it: a turn and a dip of the view, never the
 *  hero's place. Elsewhere it is an offset that grows with the square of what is left, thrown the way of the blow. */
function shake(p: Self, dt: number): Point {
  const trauma = shakeTrauma();
  if (playerFight.able && p.afoot) {
    const rose = trauma - p.quake;
    if (rose > 0.01) {
      const [dx, dz] = shakeDir(), far = Math.hypot(dx, dz) || 1, c = Math.cos(p.camera.rotation.y), s = Math.sin(p.camera.rotation.y);
      playerFight.shake.quake(rose * SHAKE_WEIGHT_MAX, (dx * c - dz * s) / far, (-dx * s - dz * c) / far);
    }
    decayShake(dt);
    p.quake = shakeTrauma();
    return NONE;
  }
  if (trauma <= 0) return NONE;
  const [dx, dz] = shakeDir();
  const off = trauma > 0.01 ? shakeOffset(trauma, performance.now() * 0.05, dx, dz, 0.55 * SHAKE_WEIGHT_MAX * SHAKE_WEIGHT_MAX * strength()) : NONE;
  decayShake(dt);
  return off;
}

/** While a form is charging or worn the view holds a boom behind the body: `share` of the way from the eye to its end. */
function holdBehind(p: Self, at: Point, top: number, share: number, dt: number) {
  const { camera } = p, floor = lensFloor(p);
  p.boom = share;
  eye.x = at.x; eye.y = at.y + EYE_HEIGHT_M; eye.z = at.z;
  aim.set(at.x, at.y + BOOM_AIM_Y, at.z);
  camera.getWorldDirection(look);
  back.x = -look.x; back.y = -look.y; back.z = -look.z;
  // The boom pivots where the sweep starts: the aim, or under a short form's low top, inside its capsule.
  sweepStart(aim, at.y, top, from);
  let room = sweepLens(p, floor, from, back, BOOM_DIST_M), along: Point = look;
  // Looking down tips the boom up; under a low roof it would fold into the body, so the boom lies level instead
  // when that reaches further (the view's own aim is unchanged, only the camera's place).
  const level = Math.hypot(back.x, back.z);
  if (room !== null && back.y > 0 && level > 1e-3) {
    flat.x = back.x / level; flat.z = back.z / level;
    const flatRoom = sweepLens(p, floor, from, flat, BOOM_DIST_M);
    if (flatRoom === null || flatRoom > room) {
      room = flatRoom;
      fwd.x = -flat.x; fwd.z = -flat.z;
      along = fwd;
    }
  }
  heldPose(eye, from, along, share, room === null ? null : room + BOOM_WALL_GAP_M, to);
  // Damped by elapsed time, so the boom's ease is the same at 60 Hz and 120 Hz.
  const k = 1 - Math.exp(-HELD_DAMP_PER_S * dt);
  for (const a of ['x', 'y', 'z'] as const) camera.position[a] += (to[a] - camera.position[a]) * k;
}

/** The roar's camera draws back and up from the eye, and comes home to it. Rock on its way stops it BOOM_WALL_GAP_M short. */
function drawBack(p: Self, at: Point, top: number) {
  const { camera, formCam } = p;
  const pose = transformCamPose([at.x, at.y, at.z], formCam.fwd, formCam.t / TRANSFORM_CAM_SEC);
  p.boom = transformCamEnvelope(formCam.t / TRANSFORM_CAM_SEC);
  eye.x = at.x; eye.y = at.y + EYE_HEIGHT_M; eye.z = at.z;
  sweepStart(eye, at.y, top, from);
  const x = pose.position[0] - from.x, y = pose.position[1] - from.y, z = pose.position[2] - from.z, far = Math.hypot(x, y, z);
  out.x = x / far; out.y = y / far; out.z = z / far;
  revealPullIn(from, pose.position, far > 1e-3 ? sweepLens(p, lensFloor(p), from, out, far) : null, to);
  for (const a of ['x', 'y', 'z'] as const) camera.position[a] = THREE.MathUtils.lerp(camera.position[a], to[a], 0.85);
  camera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
}

export function stepView(p: Self, f: Frame) {
  const { camera, formCam } = p, { body, dt } = f, now = f.state.clock.elapsedTime;
  const pace = Math.sqrt(f.vx * f.vx + f.vz * f.vz);
  // The motion setting (0 with reduced motion) scales all that moves the view and is not the player's own doing.
  const motion = Math.min(1, strength());
  widen(p, f, pace, motion);
  const walks = f.grounded && !f.swimming; // a diver on the bed takes no steps
  const bob = walks && pace > 1 ? Math.sin(now * 15) * EYE_BOB_M * motion : 0;
  tread(p, f, walks, pace);
  const off = shake(p, dt), kick = stepKick(p.kick, dt);

  // The view stands where this frame's move ends, not where the last world step left the body: the steps come at 60 Hz,
  // so on a faster screen the stepped body moves 23 cm on one frame and nothing on the next. What is drawn on the body
  // (a beast) stands there too, over Rapier's own interpolation, which runs a step behind
  // and unevenly between 60 Hz and its multiples. A teleport drops the move still owed, so nothing smears across one.
  const at = body.nextTranslation();
  p.anchor.current?.parent?.position.copy(at);

  if (formCam.active) {
    const shape = body.collider(0), top = shape ? shape.halfHeight() + shape.radius() : Infinity;
    const { beastFormActive, beastCharging } = useGameStore.getState();
    advanceTransformCam(formCam, dt, beastFormActive || beastCharging);
    const share = heldBlend(formCam);
    if (share !== null) holdBehind(p, at, top, share, dt);
    else if (formCam.active) drawBack(p, at, top);
  }
  if (!formCam.active) {
    // The saddle's height, as far as the roof over it lets the eye go.
    const mount = riding();
    eye.x = at.x; eye.y = at.y + EYE_HEIGHT_M; eye.z = at.z;
    const roof = mount ? sweepCamera(p, eye, UP, MOUNTS[mount].eye) : null;
    camera.position.set(
      at.x + off.x + kick.x * motion,
      at.y + EYE_HEIGHT_M + rideEye(dt, roof ?? undefined) + bob + off.y + kick.y * motion,
      at.z + off.z + kick.z * motion,
    );
    markFollowView(true);
  }
  p.under = f.waterFace !== null && camera.position.y < f.waterFace;

  camera.rotation.order = 'YXZ';
  camera.rotation.y += rideTurn(p.travel.ride);
  camera.rotation.x = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, camera.rotation.x));
  // The kite's lean in a turn and the deck's in a swell, eased in and out. While a mission turns the view over
  // (missions/tower/run.ts) the roll is its own.
  const roll = f.aboard && !f.aboard.steering ? f.aboard.roll * strength() : viewRoll(strength());
  if (!camera.userData.rolling && (roll !== 0 || camera.rotation.z !== 0)) {
    camera.rotation.z += (roll - camera.rotation.z) * (1 - Math.exp(-7 * dt));
    if (roll === 0 && Math.abs(camera.rotation.z) < 1e-3) camera.rotation.z = 0;
  }
  if (!p.faced && at.y > 0) {
    // A new player opens facing the cold brazier, which the first fight comes over (night/firstFight.ts).
    camera.rotation.set(0, useGameStore.getState().hearthLit === false ? Math.atan2(-HEARTH_BRAZIER.x, -HEARTH_BRAZIER.z) : 0, 0);
    p.faced = true;
  }
}
