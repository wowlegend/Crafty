// playerTravel.ts: the Player loop's side of travel (player/Player.tsx): reads the world for travel.ts and says what the
// player should hear.
import { sprung } from './springs.ts';
import { reshaped } from '../powers/form.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3, type Camera } from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { Input } from '../input/inputState.ts';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { landStands } from '../world/loadedChunks.ts';
import { lawHere, surfaceBlockAt } from '../world/climate.ts';
import { isWorldFrozen } from '../game/worldClock.ts';
import { moveVector } from '../game/locomotion.ts';
import { hasPower } from './powers.ts';
import { makeLadder, stepLadder, nearLadder, type Climber } from './ladder.ts';
import { opensItself, noteFlown } from './lookout.ts';
import { updraftAt } from './updrafts.ts';
import { takePress } from '../input/inputState.ts';
import { riding } from '../pets/ride.ts';
import { playerFight } from '../fight/playerFight.ts';
import { cm, tellsWay } from '../net/ways.ts';
import { HOLDS, stepTravel, foldTravel, leftBehind, noteKite, noteHook, hookCue, tossDue, dropToss, travelPose, type ClimbWord, type HookWord, type Travel, type TravelFrame, type Trip } from './travel.ts';
import { HOOK, AIM_RINGS, type Anchor } from './hook.ts';
import { anyHolds, holdAt } from './climb.ts';
import { dirFromBody, dirToBody, fromBody, movesAbout, toBody, type V3 } from '../game/movingGround.ts';

const FEET_M = 0.9; // the base capsule's half height
const DOWN: Readonly<Point> = { x: 0, y: -1, z: 0 };
const CLEARANCE_RAY_M = 8;
const HELD: Readonly<Trip> = { on: true, vel: { x: 0, y: 0, z: 0 }, opened: false, closed: null, hook: null };
const HOOK_NEAR_M = 2.5;
const FALL_CATCH_MPS = -5; // falling this fast past a hold, a hand catches it

/** The frame, as the Player loop has it (player/Player.tsx). */
interface Now {
  dt: number;
  grounded: boolean;
  live: boolean;
  filmed?: boolean;
  /** This frame's press made a jump. */
  jumped: boolean;
  input: Readonly<Input>;
  camera: Camera;
  /** The body's middle, and the velocity it carries in. */
  pos: Readonly<Point>;
  vx: number;
  vy: number;
  vz: number;
  /** Metres over the ship's deck, for whoever is aboard. */
  over?: number;
  /** The height of the water under or over the player, or null. */
  face: number | null;
  world: RAPIER.World;
  rapier: typeof RAPIER;
  body: RAPIER.RigidBody;
  filter: (collider: RAPIER.Collider) => boolean;
}
/** An anchor on what it bit: on a thing that moves, that body and its place and face in the body's own frame. */
interface Bite extends Anchor {
  on?: RAPIER.RigidBody;
  local?: V3;
  face?: V3;
  /** Seconds since a still one was last looked at. */
  look?: number;
}

let ray: RAPIER.Ray | null = null;
const _dir = new Vector3(), _right = new Vector3(), _up = new Vector3(), _aim = new Vector3(), _p = new Vector3();

/** A ray at everything solid but the player and loose debris. */
function cast(now: Now, o: Readonly<Point>, d: Readonly<Point>, reach: number) {
  ray ||= new now.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z;
  ray.dir.x = d.x; ray.dir.y = d.y; ray.dir.z = d.z;
  return now.world.castRayAndGetNormal(ray, reach, true, now.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, now.body, now.filter);
}

/** Where a hook thrown along the gaze would bite, or null: the first of hook.ts AIM_RINGS that meets anything in reach. */
function aimHook(now: Now): Bite | null {
  const eye = now.camera.position;
  now.camera.getWorldDirection(_dir);
  _right.set(1, 0, 0).applyQuaternion(now.camera.quaternion);
  _up.set(0, 1, 0).applyQuaternion(now.camera.quaternion);
  for (const [r, u] of AIM_RINGS) {
    _aim.copy(_dir).addScaledVector(_right, r).addScaledVector(_up, u).normalize();
    const hit = cast(now, eye, _aim, HOOK.reach);
    if (!hit || hit.timeOfImpact < HOOK_NEAR_M) continue;
    const d = hit.timeOfImpact;
    const a: Bite = { x: eye.x + _aim.x * d, y: eye.y + _aim.y * d, z: eye.z + _aim.z * d, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z, d };
    // Something that moves (the giant, the ship while a friend sails her) carries the hook: the anchor is kept in its own frame.
    const on = movesAbout(hit.collider) ? hit.collider.parent() : null;
    if (on) {
      a.on = on;
      a.local = toBody(on, a);
      a.face = dirToBody(on, { x: a.nx, y: a.ny, z: a.nz });
    }
    return a;
  }
  return null;
}

const HOLD_EVERY_S = 0.2;
/** Keep `a` on what it bit; false once that is gone: the body removed, or the wall dug out from behind the claw. */
function followAnchor(a: Bite) {
  if (!a.on || !a.local || !a.face) {
    a.look = (a.look ?? 0) + frame.dt;
    if (a.look < HOLD_EVERY_S) return true;
    a.look = 0;
    _p.set(a.x + a.nx * 0.4, a.y + a.ny * 0.4, a.z + a.nz * 0.4);
    return !!cast(now_!, _p, _dir.set(-a.nx, -a.ny, -a.nz), 1.2);
  }
  if (!a.on.isValid()) return false;
  fromBody(a.on, a.local, _p);
  a.x = _p.x; a.y = _p.y; a.z = _p.z;
  dirFromBody(a.on, a.face, _p);
  a.nx = _p.x; a.ny = _p.y; a.nz = _p.z;
  return true;
}

const LEDGE_UP_M = 2.6;
/** Metres from the feet up to a top the player can climb onto just past `a`, or null: nothing over the face there, and a floor. */
function edgeAt(now: Now, a: Anchor) {
  const flat = Math.hypot(a.nx, a.nz);
  if (flat < 0.3) return null;
  const nx = a.nx / flat, nz = a.nz / flat;
  const over = { x: a.x + nx * 0.5, y: a.y + LEDGE_UP_M, z: a.z + nz * 0.5 };
  if (cast(now, { x: over.x, y: a.y, z: over.z }, { x: 0, y: 1, z: 0 }, LEDGE_UP_M)) return null; // an overhang
  if (cast(now, over, { x: -nx, y: 0, z: -nz }, 1.4)) return null; // the face goes on up
  const top = cast(now, { x: a.x - nx * 0.7, y: over.y, z: a.z - nz * 0.7 }, DOWN, LEDGE_UP_M + 0.4);
  if (!top || top.normal.y < 0.6) return null;
  return over.y - top.timeOfImpact - (now.pos.y - FEET_M);
}

const CUE_EVERY_S = 0.1, CUE_UP_M = 1.5, CUE_FAR_M = 5;
let cueWait = 0;
/** `able`: the player owns a hook and has the hands to throw it. */
function cueHook(tr: Travel, now: Now, able: boolean) {
  if (!able || !now.live || tr.next || tr.mode === 'haul') { hookCue.on = false; cueWait = 0; return; }
  cueWait -= now.dt;
  if (cueWait > 0) return;
  cueWait = CUE_EVERY_S;
  const a = aimHook(now);
  // The ground at the player's feet is in reach too, and marking it would be a mark that never goes out.
  hookCue.on = !!a && a.d > CUE_FAR_M && (!!a.on || a.y > now.pos.y + CUE_UP_M);
  if (a) { hookCue.x = a.x; hookCue.y = a.y; hookCue.z = a.z; hookCue.d = a.d; }
}

const feet = { x: 0, y: 0, z: 0 };
const rung: Climber & { feet: Point } = { dt: 0, feet, grounded: false, live: false, jump: false, wish: false, wx: 0, wz: 0, fx: 0, fz: 0 };
const CLIMBING: Trip = { on: true, vel: { x: 0, y: 0, z: 0 }, opened: false, closed: null, hook: null };
const RUNG_M = 1.5;
/** The ladder's frame, or null with no hand on one. */
function climb(tr: Travel, now: Now, press: boolean) {
  const s = (tr.ladder ||= makeLadder());
  if (tr.mode || tr.next) { s.on = null; return null; }
  if (!s.on && s.off <= 0 && !nearLadder(now.pos)) return null;
  now.camera.rotation.order = 'YXZ';
  const yaw = now.camera.rotation.y;
  rung.fx = -Math.sin(yaw); rung.fz = -Math.cos(yaw);
  const wish = moveVector(rung.fx, rung.fz, now.input, 1);
  feet.x = now.pos.x; feet.y = now.pos.y - FEET_M; feet.z = now.pos.z;
  rung.dt = now.dt; rung.grounded = now.grounded; rung.live = now.live; rung.jump = press;
  rung.wish = wish.moving; rung.wx = wish.x; rung.wz = wish.z;
  const vel = stepLadder(s, rung);
  if (!vel) { s.climbed = 0; return null; }
  if (s.on) travelPose.heading = Math.atan2(s.on.ox, s.on.oz);
  s.climbed = (s.climbed ?? 0) + Math.abs(vel.y) * now.dt;
  if (s.climbed > RUNG_M / 2) {
    s.climbed -= RUNG_M / 2;
    useGameStore.getState().playSpatialSound?.('footstep:stone', [feet.x, feet.y, feet.z], 0.5, 8);
  }
  CLIMBING.vel = vel;
  return CLIMBING;
}

const borneBy = { x: 0, y: 0, z: 0 }, BORNE: Trip = { on: true, vel: borneBy, opened: false, closed: null, hook: null, borne: true };
/** Off a mushroom's cap. */
const SLUNG: Trip = { on: true, vel: { x: 0, y: 0, z: 0 }, opened: false, closed: null, hook: null, slung: true };
const THROWN: Trip = { on: true, vel: borneBy, opened: false, closed: null, hook: null, thrown: true };
let borneNow = false, borneFor = false; // this frame, and the one before
/** How fast they go about in a wind that carries them, and leave the ground in it, m/s. */
const DRIFT_MPS = 5, LIFTS_OFF = 3;
/** The frame of a player with no kite open whom the air itself carries, or lets down softly (missions/secrets/loft.ts), or null. */
function borne(tr: Travel, now: Now) {
  if (tr.mode || tr.next) return null;
  if (borneFor && isWorldFrozen()) { borneNow = true; return HELD; }
  if (GameMethods.mission?.slings?.()) { borneNow = true; return SLUNG; }
  const along = GameMethods.mission?.carry?.(now.pos);
  if (along) {
    borneBy.x = along.x; borneBy.z = along.z;
    // Off the floor at once, or the floor holds them; under water, where a swimmer counts as standing, there is none to leave.
    borneBy.y = now.grounded && !(now.face !== null && now.pos.y < now.face) ? Math.max(along.y, LIFTS_OFF) : along.y;
    borneNow = true;
    return BORNE;
  }
  const thrown = now.live ? sprung(now.pos, now.vy, now.dt) : 0;
  if (thrown) {
    borneBy.x = now.vx; borneBy.y = thrown; borneBy.z = now.vz;
    return THROWN;
  }
  const up = GameMethods.mission?.lift?.(now.pos) ?? 0, soft = up || now.grounded || now.vy > -1 ? Infinity : GameMethods.mission?.soft?.(now.pos) ?? Infinity;
  if (!up && now.vy > -soft * 0.96) return null;
  now.camera.rotation.order = 'YXZ';
  const yaw = now.camera.rotation.y, wish = moveVector(-Math.sin(yaw), -Math.cos(yaw), now.input, 1), pace = wish.moving && now.live ? DRIFT_MPS : 0, ease = Math.min(1, now.dt * 3);
  borneBy.x = now.vx + (wish.x * pace - now.vx) * ease;
  borneBy.z = now.vz + (wish.z * pace - now.vz) * ease;
  // Gravity has had its share of the speed they come in with: the air's own is kept from one frame to the next. Off the floor at once, or the floor holds them.
  const vy = Math.max(borneFor ? borneBy.y : now.vy, now.grounded && up > LIFTS_OFF ? LIFTS_OFF : -Infinity);
  borneBy.y = up ? vy + (up - vy) * Math.min(1, now.dt * 2.6) : -soft;
  borneNow = true;
  return BORNE;
}

let now_: Now | null = null; // the frame being answered, for the closures below: stepTravel is all that calls them
const frame: TravelFrame = {
  dt: 0, grounded: false, live: false, down: false, jumped: false, allowed: false, hookAllowed: false, hookDown: false,
  pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, left: false, right: false, back: false, forward: false,
  fx: 0, fz: 0, wish: false, wx: 0, wz: 0, updraft: 0, water: false,
  clearance() {
    if (now_?.over !== undefined && now_.over < CLEARANCE_RAY_M) return now_.over; // aboard the ship: her deck, which no world ray meets
    const hit = GameMethods.castWorldRay?.(frame.pos, DOWN, CLEARANCE_RAY_M);
    const solid = hit ? hit.toi - FEET_M : Infinity;
    // The ray goes through water: two quick taps at the face are a hop out, not a kite an arm over it.
    const face = now_?.face ?? null;
    return face === null ? solid : Math.min(solid, frame.pos.y - FEET_M - face);
  },
  ready: landStands,
  landY: (x, z) => surfaceBlockAt(x, z).groundY + FEET_M,
  aim: () => aimHook(now_!),
  edge: (a) => edgeAt(now_!, a),
  follow: followAnchor,
  hold: () => (anyHolds() ? holdAt(frame.pos, frame.wish, frame.wx, frame.wz, !frame.grounded && frame.vel.y < FALL_CATCH_MPS) : null),
};

const CLIMB_VOICE: Record<ClimbWord, VoiceName | null> = { took: 'kiteFold', leapt: 'jump', off: 'jump', over: 'swing', let: null };

const HOOK_VOICE: Record<HookWord, VoiceName | null> = { thrown: 'hookShot', missed: 'hookMiss', bit: 'hookBite', arrived: 'kiteFold', hung: null, leapt: 'jump', let: 'hookLoose' };

// What a friend sees of it beside the kite (net/ui/Friends.tsx, FriendHook.tsx): hanging or climbing, and which way they face the wall; and the line, whither, and
// whether it has bitten.
tellsWay('hold', () => {
  const { doing } = playerFight;
  if (reshaped() || (doing !== 'climb' && (doing !== 'hang' || travelPose.mode === 'glide'))) return null;
  return doing === 'climb' ? [HOLDS.climb, cm(Math.atan2(Math.sin(travelPose.heading), Math.cos(travelPose.heading)))] : [HOLDS.hang];
});
tellsWay('hook', () => (travelPose.line > 0 ? [cm(travelPose.hx), cm(travelPose.hy), cm(travelPose.hz), travelPose.line < 1 ? 0 : 1] : null));

/** A frame with the ship's wheel in their hands: no hook is out or offered, and a key pressed now is not kept for when they let go. */
export function handsFull(tr: Travel, input: Readonly<Input>) {
  noteKite(tr, input.kite, takePress('kite'));
  noteHook(tr, input.hook, takePress('hook'));
  tr.pressed = tr.hookPressed = false;
  foldTravel(tr); // they came to it on the hook's line, which else hauls them off her deck once they let go
  tr.next = null;
  dropToss();
  travelPose.line = 0;
  hookCue.on = false;
  return null;
}

/** This frame's travel, or null when nothing of it is on and nothing carries over. */
export function travelPlayer(tr: Travel, now: Now): Readonly<Trip> | null {
  borneFor = borneNow; borneNow = false;
  // In the sea overhead the same press is a stroke (player/footing.ts), and no kite opens in water.
  const kite = hasPower('glider') && lawHere() !== 'deep', hook = hasPower('hook');
  const { pos, camera, input } = now;
  const press = noteKite(tr, input.kite, takePress('kite'));
  const thrown = noteHook(tr, input.hook, takePress('hook'));
  if (!now.live) tr.pressed = tr.hookPressed = false; // pressed in a panel, meant for the panel
  leftBehind(tr);
  // A pause or a hitstop holds the player where they hang, and a film a kite or a line that would fly on with nobody to see where.
  if (tr.mode && (isWorldFrozen() || (now.filmed && (tr.mode === 'glide' || tr.mode === 'haul')))) return HELD;
  const s = useGameStore.getState();
  const own = !s.beastFormActive && !s.beastCharging && !riding() && !reshaped();
  // What carries them (missions/secrets/) lets go of whoever jumps, throws the hook, hangs on something else or is no more on their own feet: else the
  // ride goes on without them, to its end and its prize. A hook they have not got is no throw, and a key pressed in a panel no jump.
  if ((now.live && (press || (hook && thrown))) || tr.mode || !own) GameMethods.mission?.leave?.();
  if (own && !(hook && thrown)) {
    const rungs = climb(tr, now, press);
    if (rungs) { hookCue.on = false; tr.pressed = false; return rungs; }
  }
  if (kite && own && now.live && !tr.mode && !now.grounded && opensItself(pos, now.vy, s.travelGear.flown)) tr.pressed = true;
  if (own && !(kite && tr.pressed) && !(hook && thrown)) {
    const air = borne(tr, now);
    if (air) { hookCue.on = false; tr.pressed = tr.hookPressed = false; return air; }
  }
  // The pup leaps off a mushroom too, with whoever is on its back.
  const bounds = riding() && !reshaped() && now.live && !tr.mode ? sprung(pos, now.vy, now.dt) : 0;
  if (bounds) { tr.pressed = tr.hookPressed = false; borneBy.x = now.vx; borneBy.y = bounds; borneBy.z = now.vz; return THROWN; }
  cueHook(tr, now, hook && own);
  if (!tr.mode && !tr.guard && !tr.next && !(kite && tr.pressed) && !(hook && thrown) && !anyHolds() && !tossDue()) { tr.pressed = tr.hookPressed = false; return null; }
  now_ = now;
  frame.dt = now.dt;
  frame.grounded = now.grounded;
  frame.live = now.live;
  frame.down = input.kite;
  frame.hookDown = input.hook;
  frame.jumped = now.jumped;
  frame.pos = pos;
  frame.vel.x = now.vx; frame.vel.y = now.vy; frame.vel.z = now.vz;
  frame.allowed = kite && own;
  frame.hookAllowed = hook && own;
  frame.climbAllowed = own;
  camera.rotation.order = 'YXZ';
  frame.yaw = camera.rotation.y;
  frame.pitch = camera.rotation.x;
  frame.left = input.moveL; frame.right = input.moveR; frame.back = input.moveB; frame.forward = input.moveF;
  frame.fx = -Math.sin(frame.yaw); frame.fz = -Math.cos(frame.yaw);
  const wish = moveVector(frame.fx, frame.fz, input, 1);
  frame.wish = wish.moving && now.live; frame.wx = wish.x; frame.wz = wish.z;
  frame.updraft = Math.max(updraftAt(pos.x, pos.y, pos.z, s.litShrines), GameMethods.mission?.air?.(pos) ?? 0, GameMethods.mission?.lift?.(pos) ?? 0);
  frame.widely = lawHere() === 'wind';
  frame.water = now.face !== null && pos.y - FEET_M < now.face + 0.4;
  const trip = stepTravel(tr, frame);
  now_ = null;
  const at = [pos.x, pos.y, pos.z] as const;
  if (trip.opened) {
    emit(EVENTS.verbUsed, 'glide');
    noteFlown();
    s.playSpatialSound?.('kiteOpen', at, 1, 20);
  } else if (trip.closed) {
    s.playSpatialSound?.('kiteFold', at, 1, 12);
  }
  const grip = trip.climb && CLIMB_VOICE[trip.climb];
  if (grip) s.playSpatialSound?.(grip, at, 1, 12);
  if (trip.hook) {
    const voice = HOOK_VOICE[trip.hook];
    if (trip.hook === 'bit' && tr.hook) {
      emit(EVENTS.verbUsed, 'hook');
      s.playSpatialSound?.('hookBite', [tr.hook.anchor.x, tr.hook.anchor.y, tr.hook.anchor.z], 1, 40);
    } else if (voice) s.playSpatialSound?.(voice, at, 1, 16);
  }
  return trip;
}
