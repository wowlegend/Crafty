// travel.js: the ways a player moves that are not walking, as the Player loop meets them (Components.jsx).
//
// One record a player. Each frame the loop hands `stepTravel` where the body is, the keys and the gaze; while a way of
// travelling is on, the velocity it answers replaces the walk's and gravity's, and the same swept controller moves the
// body, so dug tunnels and built walls stop a kite as they stop a walker. `movedTravel` then hears what the sweep let
// through. What the player's friends and the third-person body need is in `travelPose`, plain numbers.
import { openGlide, stepGlide, glideVelocity, GLIDE } from './glide.js';

/** The ground must be this far under the feet for a jump press in the air to open the kite, not to wait for the landing. */
export const OPEN_CLEARANCE_M = 3.2;
const LAND_AFTER_S = 0.25; // a kite opened from the ground in rising air has not landed yet
const STALL_S = 0.12; // this long stopped by a wall folds it
const LOOKAHEAD_S = 0.45;
const UNLOADED_CLEAR_M = 3;

/** What the local player's travel looks like now, for the wing, the camera, the wind and the session's friends. */
export const travelPose = { mode: null, speed: 0, heading: 0, path: 0, bank: 0, since: 0, vx: 0, vz: 0 };

function clearPose() {
  travelPose.mode = null;
  travelPose.speed = travelPose.bank = travelPose.vx = travelPose.vz = 0;
}

export const makeTravel = () => ({ mode: null, glide: null, blocked: 0, vel: { x: 0, y: 0, z: 0 }, guard: false, held: false, pressed: false });

const HANDS_DOWN = Object.freeze({ yaw: 0, pitch: 0, left: false, right: false, back: false, updraft: 0 });

/** The kite key as it is now. A press is kept until a frame spends it, so one made inside a hitstop still counts. */
export function noteKite(tr, down) {
  if (down && !tr.held) tr.pressed = true;
  tr.held = !!down;
  return tr.pressed;
}

function open(tr, f) {
  tr.mode = 'glide';
  tr.blocked = 0;
  tr.guard = true;
  tr.glide = openGlide(f.vel.x, f.vel.y, f.vel.z, f.yaw);
  // Rising air takes the kite at once: opened on the ground it would settle back before the eased climb had begun.
  tr.glide.rise = f.updraft;
}

function close(tr) {
  tr.mode = null;
  tr.glide = null;
}

/**
 * Height to hold over land that has not arrived yet, or -Infinity: `f.ready(x, z)` says whether the ground there is
 * solid, `f.landY(x, z)` where its surface will be. A fast traveller outruns the streaming, and what they meet then is
 * a picture of the land with nothing under it.
 */
export function unloadedFloor(f, vel) {
  let floor = -Infinity;
  for (const t of [0, LOOKAHEAD_S]) {
    const x = f.pos.x + vel.x * t, z = f.pos.z + vel.z * t;
    if (!f.ready(x, z)) floor = Math.max(floor, f.landY(x, z) + UNLOADED_CLEAR_M);
  }
  return floor;
}

/**
 * One frame. `f`:
 *   dt, grounded, live       seconds; the controller's ground; whether input acts on the world
 *   down, jumped             the jump key is down (a real press, not its auto-repeat); it made a jump this frame
 *   allowed                  the player owns a kite and wears their own shape
 *   clearance()              metres of air under the feet (Infinity for none found)
 *   pos, vel                 the body's place and the velocity it carries in
 *   yaw, pitch, left, right, back, updraft
 *   ready(x, z), landY(x, z) the streamed land (unloadedFloor)
 * Returns { on, vel, opened, closed }: `on` while the velocity `vel` (m/s) is the body's; the flags for one frame.
 */
export function stepTravel(tr, f) {
  let opened = false, closed = null;
  const press = noteKite(tr, f.down);
  tr.pressed = false;
  if (tr.mode === 'glide') {
    if (!f.allowed) closed = 'lost';
    else if (f.grounded && tr.glide.t > LAND_AFTER_S) closed = 'landed';
    else if (f.water) closed = 'water';
    else if (tr.blocked > STALL_S) closed = 'wall';
    else if (press && f.live) closed = 'folded';
    if (closed) close(tr);
  } else if (press && f.live && f.allowed && !f.water && (f.updraft > 1 || (!f.grounded && !f.jumped && f.clearance() > OPEN_CLEARANCE_M))) {
    open(tr, f);
    opened = true;
  }
  if (tr.mode === null && f.grounded) tr.guard = false;

  let on = false;
  if (tr.mode === 'glide') {
    on = true;
    // Hands off the kite (a panel up, the pointer lost) flies it on as it was going.
    const c = f.live ? f : { ...HANDS_DOWN, yaw: tr.glide.heading, updraft: f.updraft };
    stepGlide(tr.glide, c, f.dt);
    glideVelocity(tr.glide, tr.vel);
  } else {
    tr.vel.x = f.vel.x; tr.vel.y = f.vel.y; tr.vel.z = f.vel.z;
  }
  // From the first flight until the feet are down again, never sink through land that is still on its way.
  if (tr.guard) {
    const floor = unloadedFloor(f, tr.vel);
    if (floor > -Infinity) {
      const up = (floor - f.pos.y) * 4;
      if (tr.vel.y < up) tr.vel.y = Math.min(up, 24);
    }
  }
  if (on) {
    travelPose.mode = 'glide';
    travelPose.speed = tr.glide.speed;
    travelPose.heading = tr.glide.heading;
    travelPose.path = tr.glide.path;
    travelPose.bank = tr.glide.bank;
    travelPose.since = tr.glide.t;
    travelPose.vx = tr.vel.x;
    travelPose.vz = tr.vel.z;
  } else {
    clearPose();
  }
  return { on, vel: tr.vel, opened, closed };
}

/** What the sweep let through of the velocity asked for, as a share of the ground covered (0 stopped, 1 free). */
export function movedTravel(tr, share, dt) {
  if (tr.mode !== 'glide') return;
  if (share < 0.35) tr.blocked += dt;
  else tr.blocked = 0;
  // A brush along a wall bleeds speed rather than holding a cruise against it.
  if (share < 0.9) tr.glide.speed = Math.max(6, tr.glide.speed * (1 - (1 - share) * Math.min(1, 5 * dt)));
}

/** The view's lean in a turn, radians. `scale` is the player's motion setting, 0 for none. */
export const viewRoll = (scale = 1) => (travelPose.mode === 'glide' ? travelPose.bank * 0.2 * scale : 0);
/** The view's angle in flight, degrees: wider with speed. */
export const viewFov = () => 82 + Math.max(0, travelPose.speed - GLIDE.cruise) * 0.75;

/** Fold it where it is, the flight's guard over land still on its way kept. */
export function foldTravel(tr) {
  if (!tr.mode) return;
  close(tr);
  clearPose();
}

/** Death, a respawn, a load: nothing is carried through. */
export function resetTravel(tr) {
  close(tr);
  tr.guard = false;
  clearPose();
}

const LEAD_S = 0.8;
/**
 * How far ahead of a flyer the land is asked for, metres on x and z: a flight crosses a chunk in under half a second, and
 * the ground it meets is the ground ahead. Kept a chunk short of the loaded square, so the player's own ground stays in it.
 */
export function travelLead(radius, chunk, out) {
  const most = Math.max(0, radius - 1) * chunk;
  const d = Math.hypot(travelPose.vx, travelPose.vz) * LEAD_S;
  const k = travelPose.mode && d > 0 ? (LEAD_S * Math.min(d, most)) / d : 0;
  out.x = travelPose.vx * k;
  out.z = travelPose.vz * k;
  return out;
}
