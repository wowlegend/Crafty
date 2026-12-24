// combatStance.ts: once a fight is joined, you can no longer outwalk it. The player travels at 14 m/s, faster than any monster, so near
// one the part of their walk that leads AWAY from it is held under the slowest pursuer's speed, and the rest to a fight's footwork.
// The caps come from the roster, so a new monster moves them by itself.
import type { Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { archetypeFor } from './mobArchetypes.ts';
import { CLIMBERS } from './localPath.ts';
import { LEAP_RANGE, mobSensePoint } from './mobSenses.ts';
import { rampVelocity, ACCEL_RATE, DECEL_RATE } from './gameFeel.ts';
import { isHostile } from '../combat/targeting.ts';
import { stance as _state, stallAnchors as _anchors, resetStance, type Stance, type StallAnchor } from './stanceState.ts';
import { worldNow, isWorldFrozen } from './worldClock.ts';

/** Every pursuer closes at least this fast (m/s) on a player who backs off. */
export const MIN_CLOSING_RATE = 1.0;
/** Backing off is never slower than this: it would read as a crawl. */
const RETREAT_FLOOR = 1.5;
/** Footwork is this much (m/s) faster than the fastest pursuer. */
const STRAFE_MARGIN = 0.5;

/** How fast each kind closes for good, times its own speed. Its rushes are faster, and are game/mobMoves.ts's. */
const CHASE: Readonly<Record<string, number>> = Object.freeze({ spider: 2, moss_brute: 4.5 });
const CHASE_USUAL = 1.5;
/** What closes on a still player, m/s. */
export const pursuitSpeed = (type: string) => MOB_TYPES[type].speed * (CHASE[type] ?? CHASE_USUAL);

/** A skeleton keeps its distance (game/mobMoves.ts): counted as a threat, it would pin a player who walks away. */
const pursues = (type: string) => type !== 'skeleton';
export const PURSUERS = Object.keys(MOB_TYPES).filter((t) => !MOB_TYPES[t].passive && pursues(t));
const SPEEDS = PURSUERS.map(pursuitSpeed);
/** Metres a second: away from the threat, and round or toward it. */
export const STANCE_CAPS = Object.freeze({ retreat: Math.max(Math.min(...SPEEDS) - MIN_CLOSING_RATE, RETREAT_FLOOR), strafe: Math.max(...SPEEDS) + STRAFE_MARGIN });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The walk (vx, vz) with its part away from the threat held to the retreat cap and the rest to the strafe cap, blended in by `w`.
 *   (awayX, awayZ)  the unit vector from the threat to the player; 0, 0 when they stand on one spot: then the whole speed is capped
 *   formMult        a form keeps its own pace in its footwork, but no form outwalks a fight; walkMult slows both
 *   gapM, dtS       how far the threat is and the frame's seconds. A straight step round a threat ends further from it than it began,
 *                   by more the longer the frame, so the step's end is pulled in to where a retreat at the cap would have ended.
 */
export function stanceVelocity(vx: number, vz: number, awayX: number, awayZ: number, w: number, formMult = 1, walkMult = 1, out: Flat = { x: 0, z: 0 }, gapM = 0, dtS = 0): Flat {
  if (w === 0) { out.x = vx; out.z = vz; return out; }
  const retreat = STANCE_CAPS.retreat * walkMult;
  const strafe = STANCE_CAPS.strafe * formMult * walkMult;
  let cx: number, cz: number;
  if (awayX === 0 && awayZ === 0) {
    const s = Math.hypot(vx, vz);
    const k = s > strafe ? strafe / s : 1;
    cx = vx * k; cz = vz * k;
  } else {
    const tx = -awayZ, tz = awayX; // the tangential axis
    let r = vx * awayX + vz * awayZ; // > 0 is away from the threat
    let t = vx * tx + vz * tz;
    if (r > retreat) r = retreat;
    if (r < -strafe) r = -strafe;
    if (t > strafe) t = strafe;
    if (t < -strafe) t = -strafe;
    if (gapM > 0 && dtS > 0) {
      const ex = gapM + r * dtS, et = t * dtS; // where the step ends, in the (away, tangent) frame from the threat
      const reach = Math.hypot(ex, et);
      const limit = gapM + retreat * dtS;
      if (reach > limit) {
        const k = limit / reach;
        r = (ex * k - gapM) / dtS;
        t = (et * k) / dtS;
      }
    }
    cx = awayX * r + tx * t;
    cz = awayZ * r + tz * t;
  }
  out.x = lerp(vx, cx, w);
  out.z = lerp(vz, cz, w);
  return out;
}

/** A threat engages within this HORIZONTAL distance (m). */
export const ENGAGE_RADIUS_M = 12;
/** The stance stays engaged this long (ms) after the last frame a threat qualified. */
export const CALM_MS = 2000;
/** w rises 0 -> 1 over ENTER_S and falls 1 -> 0 over EXIT_S (seconds). */
const ENTER_S = 0.2;
const EXIT_S = 0.6;
/** The current threat holds until another qualifier is MORE than this much nearer (m): no jitter between equals. */
const THREAT_SWITCH_M = 1.0;
/** A mob out of its strike reach that came less than STALL_PROGRESS_M nearer by its OWN steps in STALL_MS no longer counts: a husk
 *  stranded under a ledge must not hold the player to a fight forever. */
export const STALL_MS = 1500;
const STALL_PROGRESS_M = 0.5;
/** A mob within its strike reach plus this (m) is never stalled: it can hit you standing still. */
const MELEE_MARGIN_M = 1.0;

// By type, kept: archetypeFor builds a new object each time, and this is asked for every mob, every frame.
const _reach = new Map<string, { dy: number; strike: number }>();
function reachOf(type: string) {
  let r = _reach.get(type);
  if (!r) {
    const a = archetypeFor(type);
    // A climber strikes with its leap, which goes as far up as across.
    const leaps = CLIMBERS.has(type);
    r = { dy: leaps ? LEAP_RANGE : a.verticalReach, strike: leaps ? LEAP_RANGE : a.meleeRange };
    _reach.set(type, r);
  }
  return r;
}

// Where each hunting mob last made progress of its own, and when. Kept for those out of range too: a clock that began anew each time a
// stranded mob flickered over the edge of the range would never run out.
let _tag = 0;
const _sweep = (a: StallAnchor, id: number) => { if (a.seen !== _tag) _anchors.delete(id); };

/**
 * One frame of the stance: who the threat is, and how far the caps are blended in.
 *   player  the body's own x and z, and the height mobs measure the player from (mobSensePoint)
 *   nowMs   the fight's clock, which stands still while the world does
 * What counts is a living hostile that hunts, within ENGAGE_RADIUS_M and the height it can strike at, and not stalled. With none left the
 * last threat's place is kept until the calm is over, but a threat that died or went ends the fight at once: a walk over the corpse
 * must not be held back.
 */
export function stanceStep(state: Stance, mobs: readonly Mob[], player: Point, nowMs: number, dtS: number): Stance {
  _tag++;
  const px = player.x, py = player.y, pz = player.z;
  let nearId: number | null = null, nearD = Infinity, nearX = 0, nearZ = 0;
  let curD = Infinity, curX = 0, curZ = 0;
  let threatLives = false;
  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i];
    const hostile = isHostile(m);
    if (hostile && m.id === state.threatId) threatLives = true;
    if (!hostile || !m.isAggro || !pursues(m.type)) continue;
    const mx = m.position.x, mz = m.position.z;
    const dx = px - mx, dz = pz - mz;
    const d = Math.hypot(dx, dz);
    let a = _anchors.get(m.id);
    if (!a) { a = { ax: mx, az: mz, at: nowMs, seen: 0 }; _anchors.set(m.id, a); }
    a.seen = _tag;
    // The mob's own way since then, toward the player: walking up to a stranded husk is not the husk making progress.
    if (d > 1e-9 && ((mx - a.ax) * dx + (mz - a.az) * dz) / d >= STALL_PROGRESS_M) { a.ax = mx; a.az = mz; a.at = nowMs; }
    if (d > ENGAGE_RADIUS_M) continue;
    const r = reachOf(m.type);
    if (Math.abs(m.position.y - py) > r.dy) continue;
    if (d > Math.max(r.strike, m.missionReach || 0) + MELEE_MARGIN_M && nowMs - a.at >= STALL_MS) continue;
    if (d < nearD) { nearD = d; nearId = m.id; nearX = mx; nearZ = mz; }
    if (m.id === state.threatId) { curD = d; curX = mx; curZ = mz; }
  }
  _anchors.forEach(_sweep);

  if (nearId !== null) {
    state.lastEngagedAt = nowMs;
    if (curD !== Infinity && !(nearD < curD - THREAT_SWITCH_M)) {
      state.threatX = curX; state.threatZ = curZ;
    } else {
      state.threatId = nearId; state.threatX = nearX; state.threatZ = nearZ;
    }
  } else if (state.threatId !== null && !threatLives) {
    state.lastEngagedAt = -Infinity; state.w = 0; state.threatId = null;
  }
  state.engaged = nowMs - state.lastEngagedAt < CALM_MS;

  if (state.engaged) state.w = Math.min(1, state.w + dtS / ENTER_S);
  else state.w = Math.max(0, state.w - dtS / EXIT_S);
  if (!state.engaged && state.w === 0) state.threatId = null;

  if (state.threatId === null) {
    state.awayX = 0; state.awayZ = 0; state.gap = 0;
  } else {
    const ax = px - state.threatX, az = pz - state.threatZ;
    const l = Math.hypot(ax, az);
    if (l < 1e-3) { state.awayX = 0; state.awayZ = 0; state.gap = 0; } else { state.awayX = ax / l; state.awayZ = az / l; state.gap = l; }
  }
  return state;
}

/** The live stance: read it in a frame, never subscribe. */
export function getStance(): Stance {
  return _state;
}

/** Faster than anything moves the body (m/s): a terminal fall is 50, and a boss's shove on a dodge is 64. */
const TELEPORT_SPEED_MPS = 100;
/** What moves the body with no speed behind it (m): the KCC's autostep (1.05) and snap (0.5), a form's grow lift. */
const TELEPORT_SLACK_M = 2;

const _point = { x: 0, y: 0, z: 0 };
const _clamped = { x: 0, z: 0 };

/**
 * The player's frame: stanceStep on the live stance, for a body whose step starts at `body`. Its clock takes the world clock's advance but
 * never more than the frame's step: a long frame moves every mover by a capped step only, and counting all of it let go of a husk that
 * was still walking in. A body further off than anything could have moved it was teleported, and leaves the fight behind.
 */
export function stanceFrame(mobs: readonly Mob[], body: Point, dtS: number, nowMs = worldNow(), frozen = isWorldFrozen()): Stance {
  const s = _state;
  if (s.bodySeen && Math.hypot(body.x - s.bodyX, body.y - s.bodyY, body.z - s.bodyZ) > TELEPORT_SPEED_MPS * s.bodyStepS + TELEPORT_SLACK_M) {
    resetStance();
  }
  s.bodyX = body.x; s.bodyY = body.y; s.bodyZ = body.z; s.bodyStepS = dtS; s.bodySeen = true;
  const stepS = frozen ? 0 : dtS;
  if (s.worldSeenMs !== null) s.clockMs += Math.min(Math.max(0, nowMs - s.worldSeenMs), stepS * 1000);
  s.worldSeenMs = nowMs;
  mobSensePoint(body, _point);
  return stanceStep(s, mobs, _point, s.clockMs, stepS);
}

/** A velocity over the ground; `carryS`: what is left of a dodge's burst in it, seconds. */
export interface Planar extends Flat { carryS?: number }

/** The velocity a dodge leaves behind, marked so that the walk may run it down unbounded: a dodge is the way out of a fight. `carryS` is how
 *  long that may take at the slower of the ramp's two rates. */
export function dodgeBurst(x: number, z: number): Planar {
  return { x, z, carryS: Math.max(Math.abs(x), Math.abs(z)) / Math.min(ACCEL_RATE, DECEL_RATE) };
}

/**
 * The frame's walk: `mv` clamped by the stance, eased in from the last frame's velocity `planarVel`, and held to the bound again. Returns
 * the velocity to feed the body, which is the next frame's `planarVel`.
 */
export function stanceWalk(mv: Flat & { moving: boolean }, stance: Stance, loco: { moveMult: number }, walkMult: number, planarVel: Planar, dtS: number): Planar {
  let tx = mv.moving ? mv.x : 0;
  let tz = mv.moving ? mv.z : 0;
  if (mv.moving) {
    stanceVelocity(mv.x, mv.z, stance.awayX, stance.awayZ, stance.w, loco.moveMult, walkMult, _clamped, stance.gap, dtS);
    tx = _clamped.x; tz = _clamped.z;
  }
  const ramped: Planar = rampVelocity(planarVel, { x: tx, z: tz }, dtS);
  if (planarVel.carryS && planarVel.carryS > 0) {
    const left = planarVel.carryS - dtS;
    if (left > 0 && (ramped.x !== tx || ramped.z !== tz)) ramped.carryS = left;
  } else {
    holdStepBound(ramped, stance, walkMult, tx, tz, dtS);
  }
  return ramped;
}

/**
 * The bound of stanceVelocity, on what the ramp made of it. The ramp moves each axis on its own, so while the target turns (a strafe that
 * changes side) its velocity leans away from the threat. The step's end is pulled in toward the threat by `w` of what it is over: over the
 * cap, or over the target's own end where that is further, so a settled walk is never touched and nothing jumps as the weight moves.
 */
function holdStepBound(v: Flat, stance: Stance, walkMult: number, tx: number, tz: number, dtS: number) {
  const w = stance.w, gap = stance.gap;
  if (w === 0 || gap === 0 || dtS === 0) return;
  const ax = stance.awayX, az = stance.awayZ, nx = -az, nz = ax; // away, and the tangential axis
  const ex = gap + (v.x * ax + v.z * az) * dtS, et = (v.x * nx + v.z * nz) * dtS; // the step's end, from the threat
  const reach = Math.hypot(ex, et);
  const own = Math.hypot(gap + (tx * ax + tz * az) * dtS, (tx * nx + tz * nz) * dtS);
  const allowed = Math.max(gap + STANCE_CAPS.retreat * walkMult * dtS, own);
  if (reach <= allowed) return;
  const k = (reach - w * (reach - allowed)) / reach;
  const r = (ex * k - gap) / dtS, t = (et * k) / dtS;
  v.x = ax * r + nx * t;
  v.z = az * r + nz * t;
}

export { resetStance };
