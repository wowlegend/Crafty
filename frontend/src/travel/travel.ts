// travel.ts: the ways a player moves that are not walking, as the Player loop meets them (player/stride.ts).
//
// One record a player. Each frame the loop hands `stepTravel` where the body is, the keys and the gaze; while a way of
// travelling is on, the velocity it answers replaces the walk's and gravity's, and the same swept controller moves the
// body, so dug tunnels and built walls stop a kite as they stop a walker. `movedTravel` then hears what the sweep let
// through. What the player's friends and the third-person body need is in `travelPose`, plain numbers.
import type { Flat, Point } from '../types/place.ts';
import type { Hold } from './ladder.ts';
import { openGlide, stepGlide, glideVelocity, GLIDE, type Glide, type GlideKeys } from './glide.ts';
import { takePress } from '../input/inputState.ts';
import { stepClimb, facing, CLIMB, type Hold as Strip } from './climb.ts';
import { Wedge } from '../game/grounding.ts';
import { makeRide, holdRide, leaveRide, type Ride } from '../game/movingGround.ts';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { HOOK, throwHook, biteHook, stepHaul, flingFrom, leapFrom, mantle, stepFling, speedOf, type Anchor, type Hook } from './hook.ts';

/** A way of travelling while it is on. */
export type TravelMode = 'glide' | 'haul' | 'hang' | 'fling' | 'climb';
/** How a friend's page is told of a hold. */
export const HOLDS = { hang: 1, climb: 2 } as const;
/** What the hook did this frame, for the ear. */
export type HookWord = 'thrown' | 'missed' | 'bit' | 'arrived' | 'hung' | 'leapt' | 'let';

/** What climbing did this frame, for the ear. */
export type ClimbWord = 'took' | 'over' | 'leapt' | 'off' | 'let';

/** The ground must be this far under the feet for a jump press in the air to open the kite, not to wait for the landing. */
export const OPEN_CLEARANCE_M = 3.2;
const LAND_AFTER_S = 0.25; // a kite opened from the ground in rising air has not landed yet
/** A press this soon after the kite opened does not fold it: in the wind off the watchtower's board the jump itself opens it, or the first fall does, and the
 *  press "in the air" that everybody is taught then shut it over the drop. */
export const FOLD_AFTER_S = 0.6;
const STALL_S = 0.12; // this long stopped by a wall folds it
const NOWHERE_S = 0.5, NOWHERE_M = 0.35; // hauled or flung this long within this much of a spot is stopped too, though it shakes there
const STALL_FRAME_S = 1 / 30; // the most one frame can add to that: a single slow one is not a stop
const HANG_CLEAR_M = 1.1;
const LOOKAHEAD_S = 0.45;
const UNLOADED_CLEAR_M = 3;

/**
 * What the local player's travel looks like now, for the wing, the line, the camera, the wind and the session's friends.
 * 'sail' is the ship's, with her wheel in hand (ship/ship.ts). `line` is how much of the way to (hx, hy, hz) the hook has gone, 0 for none.
 */
export const travelPose: { mode: TravelMode | 'sail' | null } & Record<'speed' | 'heading' | 'path' | 'bank' | 'since' | 'vx' | 'vz' | 'line' | 'hx' | 'hy' | 'hz', number> = { mode: null, speed: 0, heading: 0, path: 0, bank: 0, since: 0, vx: 0, vz: 0, line: 0, hx: 0, hy: 0, hz: 0 };

/** The left hand on the hook's line, in the hands' own view space: `k` is how far it has reached out, 0 to 1 (TravelRig writes it). */
export const lineHand = { k: 0, x: -0.17, y: -0.2, z: -1.02 };

/** Where a hook thrown now would bite, for the mark the player sees; `on` while there is somewhere worth going. */
export const hookCue = { on: false, x: 0, y: 0, z: 0, d: 0 };

function clearPose() {
  travelPose.mode = null;
  travelPose.speed = travelPose.bank = travelPose.vx = travelPose.vz = travelPose.line = 0;
}

/** One player's travel. */
export interface Travel {
  mode: TravelMode | null;
  /** The kite, while the mode is 'glide'. */
  glide: Glide | null;
  /** The line that has bitten, while the mode is 'haul' or 'hang'; and the hook still on its way. */
  hook: Hook | null;
  next: Hook | null;
  /** Seconds of a fling. */
  t: number;
  /** Seconds stopped by a wall. */
  blocked: number;
  /** Whether they shake in one spot, as under an eave with a wall on the other side: there every few frames move them, and that is no stop. */
  nowhere: Wedge;
  vel: Point;
  /** From the first flight until the feet are down again. */
  guard: boolean;
  held: boolean;
  pressed: boolean;
  hookHeld: boolean;
  hookPressed: boolean;
  /** Their hands on a ladder (playerTravel.ts). */
  ladder?: Hold;
  /** What carries them (game/movingGround.ts). */
  ride: Ride;
  /** The strip they climb, while the mode is 'climb'; and the seconds until another may be taken. */
  climb: Strip | null;
  again: number;
  /** This fling is a throw (tossPlayer), and one no leaning turns. */
  tossed: boolean;
  hard: boolean;
}

let toss: (Point & { hard: boolean }) | null = null;
/** Throw this browser's player: `v` in m/s, theirs until they land or catch hold of something. A `hard` throw is one no leaning turns. */
export function tossPlayer(v: Readonly<Point>, hard = false) { toss = { x: v.x, y: v.y, z: v.z, hard }; }
/** A throw that found the player's hands full comes to nothing. */
export function dropToss() { toss = null; }
export const tossDue = () => toss !== null;
let elsewhere = false;
/** This browser's player has been set down in another place: the line they hung on, the hook on its way and the kite stay where they were. */
export function leaveTravel() { elsewhere = true; }
const NO_LEAN = Object.freeze({ wish: false, wx: 0, wz: 0 });

/** What the Player loop tells of one frame. */
export interface TravelFrame extends GlideKeys {
  dt: number;
  /** The controller's ground. */
  grounded: boolean;
  /** Input acts on the world. */
  live: boolean;
  /** The jump key is down (a real press, not its auto-repeat); it made a jump this frame. */
  down: boolean;
  jumped: boolean;
  /** The player owns a kite and wears their own shape; and the same of the hook, and its key. */
  allowed: boolean;
  hookAllowed: boolean;
  hookDown: boolean;
  /** The air rises everywhere here: the kite waits for a press in the air, or nobody could jump. */
  widely?: boolean;
  /** Metres of air under the feet, Infinity for none found. */
  clearance(): number;
  /** The body's place, and the velocity it carries in. */
  pos: Readonly<Point>;
  vel: Point;
  forward: boolean;
  /** The gaze's forward on the ground plane; whether the keys ask to move, and where. */
  fx: number;
  fz: number;
  wish: boolean;
  wx: number;
  wz: number;
  water: boolean;
  /** Where a hook thrown now would bite. */
  aim(): Anchor | null;
  /** Metres from the feet up to a ledge the player can climb onto there. */
  edge(anchor: Anchor): number | null;
  /** The player wears their own shape; the strip they are walking or falling into. */
  climbAllowed?: boolean;
  hold?(): Strip | null;
  /** Moves an anchor with the thing it bit; false once that is gone. */
  follow?(anchor: Anchor): boolean;
  /** The streamed land: whether the ground there is solid, and where its surface will be. */
  ready(x: number, z: number): boolean;
  landY(x: number, z: number): number;
}

/** `on` while the velocity `vel` (m/s) is the body's; the rest for one frame. */
export interface Trip {
  on: boolean;
  vel: Readonly<Point>;
  opened: boolean;
  closed: 'lost' | 'landed' | 'water' | 'wall' | 'folded' | null;
  hook: HookWord | null;
  climb?: ClimbWord | null;
  /** The air itself carries them: they float in it. */
  borne?: true;
  /** They hang by their hands from what carries them, which moves them itself (missions/lanterns/). */
  slung?: true;
  /** For this one frame, and then they fly as after any leap: it takes nothing out of their hands. */
  thrown?: true;
}

export const makeTravel = (): Travel => ({ tossed: false, hard: false, ride: makeRide(), climb: null, again: 0, mode: null, glide: null, hook: null, next: null, t: 0, blocked: 0, nowhere: new Wedge(NOWHERE_S, NOWHERE_M), vel: { x: 0, y: 0, z: 0 }, guard: false, held: false, pressed: false, hookHeld: false, hookPressed: false });

const HANDS_DOWN: Readonly<GlideKeys> = { yaw: 0, pitch: 0, left: false, right: false, back: false, updraft: 0 };

/** The kite key as it is now, `tapped` a press since the last frame. A press is kept until a frame spends it, so one made inside a hitstop still counts. */
export function noteKite(tr: Travel, down: boolean, tapped = false) {
  if (tapped || (down && !tr.held)) tr.pressed = true;
  tr.held = !!down;
  return tr.pressed;
}

/** The hook's key, kept the same way. */
export function noteHook(tr: Travel, down: boolean, tapped = false) {
  if (tapped || (down && !tr.hookHeld)) tr.hookPressed = true;
  tr.hookHeld = !!down;
  return tr.hookPressed;
}

function open(tr: Travel, f: TravelFrame) {
  tr.mode = 'glide';
  tr.blocked = 0;
  tr.guard = true;
  tr.glide = openGlide(f.vel.x, f.vel.y, f.vel.z, f.yaw);
  // Rising air takes the kite at once: opened on the ground it would settle back before the eased climb had begun.
  tr.glide.rise = f.updraft;
  leaveRide(tr.ride);
}

function close(tr: Travel) {
  tr.mode = null;
  tr.glide = null;
  tr.hook = null;
  tr.climb = null;
}

function fling(tr: Travel, v: Readonly<Point>) {
  tr.mode = 'fling';
  tr.tossed = false;
  tr.hook = null;
  tr.climb = null;
  tr.t = 0;
  tr.blocked = 0;
  tr.guard = true; // a giant throws a player further than a slow phone's land has come
  tr.vel.x = v.x; tr.vel.y = v.y; tr.vel.z = v.z;
}

/** The hook's frame: throws it, lets it bite, and moves the player on the line. Returns what happened, for the ear. */
function stepHook(tr: Travel, f: TravelFrame, jump: boolean): HookWord | null {
  const press = noteHook(tr, f.hookDown);
  tr.hookPressed = false;
  let said: HookWord | null = null;
  if (press && f.live) {
    const anchor = f.hookAllowed ? f.aim() : null;
    if (anchor) { tr.next = throwHook(anchor, anchor.d); said = 'thrown'; } else said = 'missed';
  }
  if (!f.hookAllowed) tr.next = null;
  if (tr.next) {
    tr.next.t += f.dt;
    if (!f.hookDown) tr.next.held = false;
    if (tr.next.t >= tr.next.eta) {
      const h = tr.next;
      const from = tr.mode === 'hang' ? { x: 0, y: 0, z: 0 } : f.vel;
      close(tr); // a kite folds, a hang lets go
      tr.next = null;
      biteHook(h, from);
      if (f.grounded) h.vel.y = Math.max(0, h.vel.y); // the step that holds a walker down is not the line's
      tr.hook = h;
      tr.mode = 'haul';
      tr.guard = true;
      tr.blocked = 0;
      return 'bit';
    }
  }
  const h = tr.hook!; // read only in the two modes that have one
  const nowhere = tr.nowhere.held(f.pos, f.dt, tr.mode === 'fling' ? tr.t > 0 : tr.mode === 'haul' && h.t > 0 && !f.back), still = nowhere || tr.blocked > STALL_S;
  if (tr.mode === 'haul') {
    if (f.follow?.(h.anchor) === false || !f.hookAllowed || !f.live) { fling(tr, h.vel); return 'let'; }
    if (jump) { const v = flingFrom(h); v.y += 4; fling(tr, v); return 'leapt'; }
    if (f.hookDown && h.held) h.heldFor += f.dt;
    else if (h.heldFor > HOOK.tap) { fling(tr, flingFrom(h)); return 'let'; }
    else h.held = false; // a tap rides the line to its end
    // Back swings on the line, pressed since the bite and off the ground: a player backing away on foot still gets hauled.
    if (!f.back) h.braced = true;
    let end = stepHaul(h, f.pos, f, f.dt, f.back && h.braced && !f.grounded);
    if (still) end = Math.hypot(h.anchor.x - f.pos.x, h.anchor.y - f.pos.y, h.anchor.z - f.pos.z) < 4 ? 'arrived' : 'gave';
    if (end === 'gave') { fling(tr, still ? { x: 0, y: 0, z: 0 } : h.vel); return 'let'; }
    if (end === 'arrived') {
      if (h.anchor.ny > 0.7) { fling(tr, { x: h.vel.x * 0.3, y: 3, z: h.vel.z * 0.3 }); return 'arrived'; }
      const rise = f.edge(h.anchor);
      if (rise !== null) { fling(tr, mantle(h, rise)); return 'arrived'; }
      // Feet at the ground: there is nothing to hang from here.
      if (f.grounded || f.clearance() < HANG_CLEAR_M) { close(tr); return 'arrived'; }
      tr.mode = 'hang';
      h.braced = !f.back;
      return 'hung';
    }
  } else if (tr.mode === 'hang') {
    if (!f.back) h.braced = true;
    if (f.follow?.(h.anchor) === false || !f.hookAllowed || f.grounded) { close(tr); return 'let'; }
    if (f.live && jump) { fling(tr, leapFrom(h, f.fx, f.fz)); return 'leapt'; }
    if (f.live && f.back && h.braced && !tr.next) { close(tr); return 'let'; }
  } else if (tr.mode === 'fling') {
    tr.t += f.dt;
    // Water takes whoever comes down in it, not the swimmer on their way up a bank.
    if ((f.grounded && tr.t > 0.12 && tr.vel.y <= 0) || nowhere || (tr.blocked > STALL_S && !tr.tossed) || (f.water && tr.vel.y <= 0) || (!stepFling(tr.vel, tr.tossed && tr.hard ? NO_LEAN : f, f.dt) && !tr.tossed)) tr.mode = null;
  }
  return said;
}

/** A frame of climbing (climb.ts): takes the strip walked or fallen into, climbs it, and leaves it. Returns what happened, for the ear. */
function stepHold(tr: Travel, f: TravelFrame, jump: boolean): ClimbWord | null {
  tr.again = Math.max(0, tr.again - f.dt);
  if (tr.mode !== 'climb' || !tr.climb) {
    if (tr.again > 0 || tr.next || !f.live || !f.climbAllowed || (tr.mode !== null && tr.mode !== 'fling' && tr.mode !== 'glide')) return null;
    const strip = f.hold?.();
    if (!strip) return null;
    close(tr);
    tr.mode = 'climb';
    tr.climb = strip;
    if (strip.on) holdRide(tr.ride, strip.on);
    return 'took';
  }
  const h = tr.climb;
  const end = f.climbAllowed ? stepClimb(h, f, jump && f.live, tr.vel) : 'lost';
  if (h.on && end !== 'lost') holdRide(tr.ride, h.on);
  if (!end) return null;
  tr.again = end === 'off' ? CLIMB.again * 2 : CLIMB.again;
  if (end === 'foot' || end === 'lost') { close(tr); return 'let'; }
  fling(tr, tr.vel);
  return end;
}

/**
 * Height to hold over land that has not arrived yet, or -Infinity: `f.ready(x, z)` says whether the ground there is
 * solid, `f.landY(x, z)` where its surface will be. A fast traveller outruns the streaming, and what they meet then is
 * a picture of the land with nothing under it.
 */
export function unloadedFloor(f: Pick<TravelFrame, 'pos' | 'ready' | 'landY'>, vel: Readonly<Flat>) {
  let floor = -Infinity;
  for (const t of [0, LOOKAHEAD_S]) {
    const x = f.pos.x + vel.x * t, z = f.pos.z + vel.z * t;
    if (!f.ready(x, z)) floor = Math.max(floor, f.landY(x, z) + UNLOADED_CLEAR_M);
  }
  return floor;
}

/** One frame. */
export function stepTravel(tr: Travel, f: TravelFrame): Trip {
  let opened = false, closed: Trip['closed'] = null;
  const press = noteKite(tr, f.down);
  tr.pressed = false;
  if (toss) {
    fling(tr, toss);
    tr.next = null; tr.glide = null;
    tr.tossed = true; tr.hard = toss.hard;
    tr.again = CLIMB.again;
    leaveRide(tr.ride);
    toss = null;
  }
  const was = tr.mode;
  const hook = f.hookDown || tr.hookHeld || tr.hookPressed || tr.next || (tr.mode && tr.mode !== 'glide' && tr.mode !== 'climb') ? stepHook(tr, f, press) : null;
  const climb = stepHold(tr, f, press);
  const spent = was === 'haul' || was === 'hang' || was === 'climb'; // the jump key was the line's this frame
  if (tr.mode === 'glide' && tr.glide) {
    if (!f.allowed) closed = 'lost';
    else if (f.grounded && tr.glide.t > LAND_AFTER_S) closed = 'landed';
    else if (f.water) closed = 'water';
    else if (tr.blocked > STALL_S) closed = 'wall';
    else if (press && f.live && tr.glide.t > FOLD_AFTER_S) closed = 'folded';
    if (closed) close(tr);
  } else if (press && !spent && (tr.mode === null || tr.mode === 'fling') && f.live && f.allowed && !f.water && (f.updraft > 1 && !(f.widely && (f.grounded || f.jumped)) || (!f.grounded && !f.jumped && f.clearance() > OPEN_CLEARANCE_M))) {
    open(tr, f);
    opened = true;
  }
  if (tr.mode === null && f.grounded) tr.guard = false;

  let on = false;
  if (tr.mode === 'glide' && tr.glide) {
    on = true;
    // Hands off the kite (a panel up, the pointer lost) flies it on as it was going.
    const c = f.live ? f : { ...HANDS_DOWN, yaw: tr.glide.heading, updraft: f.updraft };
    stepGlide(tr.glide, c, f.dt);
    glideVelocity(tr.glide, tr.vel);
  } else if (tr.mode === 'haul' && tr.hook) {
    on = true;
    tr.vel.x = tr.hook.vel.x; tr.vel.y = tr.hook.vel.y; tr.vel.z = tr.hook.vel.z;
  } else if (tr.mode === 'hang' && tr.hook) {
    on = true;
    // Drawn in to hang just under the hook, a body's width off the face; a moving anchor carries its rider.
    const a = tr.hook.anchor;
    const k = Math.min(10, 0.5 / Math.max(f.dt, 1e-3));
    tr.vel.x = (a.x + a.nx * 0.5 - f.pos.x) * k; tr.vel.y = (a.y - 0.5 - f.pos.y) * k; tr.vel.z = (a.z + a.nz * 0.5 - f.pos.z) * k;
    const on_ = (a as Anchor & { on?: RigidBody | null }).on;
    if (on_) holdRide(tr.ride, on_);
  } else if (tr.mode === 'fling' || tr.mode === 'climb') {
    on = true;
    if (climb === 'took') tr.vel.x = tr.vel.y = tr.vel.z = 0;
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
  if (tr.mode === 'glide' && tr.glide) {
    travelPose.mode = 'glide';
    travelPose.speed = tr.glide.speed;
    travelPose.heading = tr.glide.heading;
    travelPose.path = tr.glide.path;
    travelPose.bank = tr.glide.bank;
    travelPose.since = tr.glide.t;
    travelPose.vx = tr.vel.x;
    travelPose.vz = tr.vel.z;
  } else if (on) {
    travelPose.mode = tr.mode;
    travelPose.speed = speedOf(tr.vel);
    travelPose.bank = 0;
    if (tr.climb) travelPose.heading = facing(tr.climb);
    else if (travelPose.speed > 1 && tr.mode !== 'hang') {
      travelPose.heading = Math.atan2(-tr.vel.x, -tr.vel.z);
      travelPose.path = Math.asin(Math.max(-1, Math.min(1, tr.vel.y / travelPose.speed)));
    }
    travelPose.vx = tr.vel.x;
    travelPose.vz = tr.vel.z;
  } else {
    clearPose();
  }
  const line = tr.next ?? tr.hook;
  travelPose.line = line ? (line.phase === 'shot' ? Math.min(1, line.t / Math.max(line.eta, 1e-3)) : 1) : 0;
  if (line) { travelPose.hx = line.anchor.x; travelPose.hy = line.anchor.y; travelPose.hz = line.anchor.z; }
  return { on, vel: tr.vel, opened, closed, hook, climb };
}

/** What the sweep let through: `moved` of the move `asked` for, metres each. */
export function movedTravel(tr: Travel, moved: Readonly<Point>, asked: Readonly<Point>, dt: number) {
  if (tr.mode === 'glide' && tr.glide) {
    const want = Math.hypot(asked.x, asked.z);
    if (want < 1e-4) return;
    const share = Math.min(1, Math.hypot(moved.x, moved.z) / want);
    tr.blocked = share < 0.35 ? tr.blocked + Math.min(dt, STALL_FRAME_S) : 0;
    // A brush along a wall bleeds speed rather than holding a cruise against it.
    if (share < 0.9) tr.glide.speed = Math.max(6, tr.glide.speed * (1 - (1 - share) * Math.min(1, 5 * dt)));
  } else if (tr.mode === 'haul' || tr.mode === 'fling') {
    const want = Math.hypot(asked.x, asked.y, asked.z);
    if (want < 1e-4) return;
    tr.blocked = Math.hypot(moved.x, moved.y, moved.z) / want < 0.3 ? tr.blocked + Math.min(dt, STALL_FRAME_S) : 0;
    if (tr.mode === 'fling' && tr.vel.y > 0 && moved.y < asked.y * 0.3) tr.vel.y = 0; // a ceiling
  }
}

/** The view's lean in a turn, radians. `scale` is the player's motion setting, 0 for none. */
export const viewRoll = (scale = 1) => (travelPose.mode === 'glide' ? travelPose.bank * 0.2 * scale : 0);
/** The view's angle in flight, degrees: wider with speed. */
export const viewFov = () => (travelPose.mode === 'glide' ? 82 + Math.max(0, travelPose.speed - GLIDE.cruise) * 0.75
  : 75 + Math.min(14, travelPose.speed * 0.5));

/** Fold it where it is, the flight's guard over land still on its way kept. */
export function foldTravel(tr: Travel) {
  if (!tr.mode) return;
  tr.next = null;
  close(tr);
  clearPose();
}

/** At the head of the player's frame: whoever was set down elsewhere since the last one lets go. */
export function leftBehind(tr: Travel) {
  if (!elsewhere) return;
  elsewhere = false;
  foldTravel(tr);
  letGo(tr);
}

/** The line of a hook still on its way as well: nothing else would take it out of their hand. */
export function letGo(tr: Travel) {
  tr.next = null;
  clearPose();
}

/** Death, a respawn, a load: nothing is carried through. */
export function resetTravel(tr: Travel) {
  tr.next = toss = null;
  elsewhere = false;
  leaveRide(tr.ride);
  tr.pressed = tr.hookPressed = false;
  takePress('kite'); takePress('hook');
  hookCue.on = false;
  close(tr);
  tr.guard = false;
  clearPose();
}

const LEAD_S = 0.8;
/**
 * How far ahead of a flyer the land is asked for, metres on x and z: a flight crosses a chunk in under half a second, and
 * the ground it meets is the ground ahead. Kept a chunk short of the loaded square, so the player's own ground stays in it.
 */
export function travelLead<T extends Flat>(radius: number, chunk: number, out: T) {
  const most = Math.max(0, radius - 1) * chunk;
  const d = Math.hypot(travelPose.vx, travelPose.vz) * LEAD_S;
  const k = travelPose.mode && d > 0 ? (LEAD_S * Math.min(d, most)) / d : 0;
  out.x = travelPose.vx * k;
  out.z = travelPose.vz * k;
  return out;
}
