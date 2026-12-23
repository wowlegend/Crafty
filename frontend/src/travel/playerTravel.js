// playerTravel.js: the Player loop's side of travel (Components.jsx): reads the world for travel.js and says what the
// player should hear.
import { Vector3 } from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { emit, EVENTS } from '../game/eventBus.js';
import { loadedChunkSet, chunkOf } from '../world/loadedChunks.js';
import { surfaceBlockAt, surfaceBlockUnderfoot } from '../world/climate.js';
import { isWorldFrozen } from '../game/worldClock.js';
import { moveVector } from '../game/locomotion.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { hasPower } from './powers.js';
import { makeLadder, stepLadder, nearLadder } from './ladder.js';
import { opensItself, noteFlown } from './lookout.js';
import { updraftAt } from './updrafts.js';
import { takePress } from '../input/inputState.js';
import { riding } from '../pets/ride.ts';
import { stepTravel, noteKite, noteHook, hookCue, tossDue } from './travel.js';
import { HOOK, AIM_RINGS } from './hook.js';
import { anyHolds, holdAt } from './climb.ts';
import { carrierOf, dirFromBody, dirToBody, fromBody, toBody } from '../game/movingGround.ts';

const FEET_M = 0.9; // the base capsule's half height
const DOWN = Object.freeze({ x: 0, y: -1, z: 0 });
const CLEARANCE_RAY_M = 8;
const HELD = Object.freeze({ on: true, vel: Object.freeze({ x: 0, y: 0, z: 0 }), opened: false, closed: null, hook: null });
const HOOK_NEAR_M = 2.5;
const FALL_CATCH_MPS = -5; // falling this fast past a hold, a hand catches it

let ray = null;
const _dir = new Vector3(), _right = new Vector3(), _up = new Vector3(), _aim = new Vector3(), _p = new Vector3();

/** A ray at everything solid but the player and loose debris: { timeOfImpact, normal, collider } or null. */
function cast(now, o, d, reach) {
  ray ||= new now.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z;
  ray.dir.x = d.x; ray.dir.y = d.y; ray.dir.z = d.z;
  return now.world.castRayAndGetNormal(ray, reach, true, now.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, now.body, now.filter);
}

/** Where a hook thrown along the gaze would bite, or null: the first of hook.js AIM_RINGS that meets anything in reach. */
export function aimHook(now, rings = AIM_RINGS) {
  const eye = now.camera.position;
  now.camera.getWorldDirection(_dir);
  _right.set(1, 0, 0).applyQuaternion(now.camera.quaternion);
  _up.set(0, 1, 0).applyQuaternion(now.camera.quaternion);
  for (const [r, u] of rings) {
    _aim.copy(_dir).addScaledVector(_right, r).addScaledVector(_up, u).normalize();
    const hit = cast(now, eye, _aim, HOOK.reach);
    if (!hit || hit.timeOfImpact < HOOK_NEAR_M) continue;
    const d = hit.timeOfImpact;
    const a = { x: eye.x + _aim.x * d, y: eye.y + _aim.y * d, z: eye.z + _aim.z * d, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z, d };
    // Something that moves (the giant) carries the hook: the anchor is kept in its own frame.
    a.on = carrierOf(hit.collider);
    if (a.on) {
      a.local = toBody(a.on, a);
      a.face = dirToBody(a.on, { x: a.nx, y: a.ny, z: a.nz });
    }
    return a;
  }
  return null;
}

const HOLD_EVERY_S = 0.2;
/** Keep `a` on what it bit; false once that is gone: the body removed, or the wall dug out from behind the claw. */
function followAnchor(a) {
  if (!a.on) {
    a.look = (a.look ?? 0) + frame.dt;
    if (a.look < HOLD_EVERY_S) return true;
    a.look = 0;
    _p.set(a.x + a.nx * 0.4, a.y + a.ny * 0.4, a.z + a.nz * 0.4);
    return !!cast(now_, _p, _dir.set(-a.nx, -a.ny, -a.nz), 1.2);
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
function edgeAt(now, a) {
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
function cueHook(tr, now, able) {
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
const rung = { dt: 0, feet, grounded: false, live: false, jump: false, wish: false, wx: 0, wz: 0, fx: 0, fz: 0 };
const CLIMBING = { on: true, vel: null, opened: false, closed: null, hook: null };
const RUNG_M = 1.5;
/** The ladder's frame, or null with no hand on one. */
function climb(tr, now, press) {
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
  s.climbed = (s.climbed ?? 0) + Math.abs(vel.y) * now.dt;
  if (s.climbed > RUNG_M / 2) {
    s.climbed -= RUNG_M / 2;
    useGameStore.getState().playSpatialSound?.('footstep:stone', [feet.x, feet.y, feet.z], 0.5, 8);
  }
  CLIMBING.vel = vel;
  return CLIMBING;
}

let now_ = null; // the frame being answered, for the closures below
const frame = {
  pos: null, vel: { x: 0, y: 0, z: 0 },
  clearance() {
    if (now_?.over < CLEARANCE_RAY_M) return now_.over; // aboard the ship: her deck, which no world ray meets
    const hit = GameMethods.castWorldRay?.(frame.pos, DOWN, CLEARANCE_RAY_M);
    return hit ? hit.toi - FEET_M : Infinity;
  },
  ready: (x, z) => loadedChunkSet().has(`${chunkOf(x)}_${chunkOf(z)}`),
  landY: (x, z) => surfaceBlockAt(x, z).groundY + FEET_M,
  aim: () => aimHook(now_),
  edge: (a) => edgeAt(now_, a),
  follow: followAnchor,
  hold: () => (anyHolds() ? holdAt(frame.pos, frame.wish, frame.wx, frame.wz, !frame.grounded && frame.vel.y < FALL_CATCH_MPS) : null),
};

const CLIMB_VOICE = { took: 'kiteFold', leapt: 'jump', off: 'jump', over: 'swing' };
const HOOK_VOICE = { thrown: 'hookShot', missed: 'hookMiss', bit: 'hookBite', arrived: 'kiteFold', leapt: 'jump', let: 'hookLoose' };

/**
 * This frame's travel. `now` is { dt, grounded, live, jumped, input, camera, pos, vx, vy, vz, world, rapier, body, filter }.
 * Returns stepTravel's answer, or null when nothing of it is on and nothing carries over.
 */
export function travelPlayer(tr, now) {
  const kite = hasPower('glider'), hook = hasPower('hook');
  const { pos, camera, input } = now;
  const press = noteKite(tr, input.kite, takePress('kite'));
  const thrown = noteHook(tr, input.hook, takePress('hook'));
  if (!now.live) tr.pressed = tr.hookPressed = false; // pressed in a panel, meant for the panel
  if (tr.mode && isWorldFrozen()) return HELD; // a pause or a hitstop holds the player where they hang
  const s = useGameStore.getState();
  const own = !s.beastFormActive && !s.beastCharging && !riding();
  if (own && !(hook && thrown)) {
    const rungs = climb(tr, now, press);
    if (rungs) { hookCue.on = false; tr.pressed = false; return rungs; }
  }
  if (kite && own && now.live && !tr.mode && !now.grounded && opensItself(pos, now.vy, s.travelGear.flown)) tr.pressed = true;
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
  frame.updraft = updraftAt(pos.x, pos.y, pos.z, s.litShrines);
  frame.water = pos.y - FEET_M < SEA_LEVEL + 0.4 && surfaceBlockUnderfoot(pos.x, pos.z).isWater;
  const trip = stepTravel(tr, frame);
  now_ = null;
  const at = [pos.x, pos.y, pos.z];
  if (trip.opened) {
    emit(EVENTS.verbUsed, 'glide');
    noteFlown();
    s.playSpatialSound?.('kiteOpen', at, 1, 20);
  } else if (trip.closed) {
    s.playSpatialSound?.('kiteFold', at, 1, 12);
  }
  if (trip.climb && CLIMB_VOICE[trip.climb]) s.playSpatialSound?.(CLIMB_VOICE[trip.climb], at, 1, 12);
  if (trip.hook) {
    if (trip.hook === 'bit') {
      emit(EVENTS.verbUsed, 'hook');
      s.playSpatialSound?.('hookBite', [tr.hook.anchor.x, tr.hook.anchor.y, tr.hook.anchor.z], 1, 40);
    } else if (HOOK_VOICE[trip.hook]) s.playSpatialSound?.(HOOK_VOICE[trip.hook], at, 1, 16);
  }
  return trip;
}
