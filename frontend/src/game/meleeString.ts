// meleeString.ts — the light attack becomes a three-step string that ends in a finisher (masterpiece Phase 1,
// close-quarters combat). Plan: docs/superpowers/plans/2026-10-27-crafty-combat-stance.md, Task 8.
//
// PURE and module-level, the heavyAttack.js pattern: the controller (src/player/swing.ts) presses, takes, cancels and
// ends it from input events and the frame, and the FPV hand reads it transiently. Times are the REAL clock
// (performance.now), so a hitstop does not stretch a string.
//
// THE RULES. A swing fired within STRING_WINDOW_MS of the previous one continues the string (1, 2, 3); the third is
// the FINISHER (a wider arc, 1.5x, a harder shove), after which the string starts again at 1 and the next swing waits
// FINISHER_RECOVERY_MS. A press with at most BUFFER_MS of cooldown left is BUFFERED and fires the moment the cooldown
// ends, so a player who clicks a hair early is not punished; earlier presses drop. A dodge keeps the string alive
// (it restarts an OPEN window, never a lapsed one); lost input, a form, death or a thrown heavy ends it.
//
// The weapon in hand sets the numbers (game/weapons.js weaponMoves): how many steps, how long each waits, how wide it
// sweeps. gateSwing takes them with the press; the exported constants are the plain sword's.
import type { meleeRefusal } from './heavyAttack.ts';
import { SWORD_MOVES, type Moves, type Shape, type Sweep } from './weapons.ts';

/** The string's length: the third swing is the finisher. */
export const STRING_STEPS = SWORD_MOVES.steps;
/** The light swing's cooldown, ms (the controller's MELEE_COOLDOWN before the string). */
export const SWING_COOLDOWN_MS = SWORD_MOVES.cooldownMs;
/** The next swing must START within this of the previous one, else the string restarts at step 1. */
export const STRING_WINDOW_MS = SWORD_MOVES.windowMs;
/** A press with this much cooldown left, or less, is buffered and fires when the cooldown ends. */
export const BUFFER_MS = 200;
/** After a finisher, the next swing waits this long (the commitment). */
export const FINISHER_RECOVERY_MS = SWORD_MOVES.recoveryMs;
/** The finisher's damage, x the light swing's. */
export const FINISHER_MULT = SWORD_MOVES.shapes[3].damageMult;
/** The finisher's full arc: a mob 60 degrees off the view axis is inside it, and outside the 90 degree light cone. */
export const FINISHER_ARC_RAD = SWORD_MOVES.shapes[3].arcRad;
/** The finisher's shove, x the light swing's knockback. */
export const FINISHER_SHOVE_MULT = SWORD_MOVES.shapes[3].shoveMult;
/** The walk slows while a swing is thrown: 0.6 for 120 ms after a light swing, 0.4 for 220 ms after a finisher. */
export const SWING_WALK_MULT = 0.6;
export const SWING_WALK_MS = 120;
export const FINISHER_WALK_MULT = 0.4;
export const FINISHER_WALK_MS = 220;

// The state. `last` is the step of the string so far (0 = none; it resets to 0 after a finisher), `lastSwingStep` the
// step of the most recent swing fired (3 after a finisher). Read-only to callers (readString returns it).
const S = {
  last: 0,
  readyAt: 0,
  windowEndsAt: 0,
  buffered: false,
  lastSwingAt: 0,
  lastSwingStep: 0,
  cancelAt: 0,
  walkUntil: 0,
  walkMult: 1,
};

// The moves of the weapon the last press was made with.
let M = SWORD_MOVES;

const nextStep = (now: number) => (now <= S.windowEndsAt && S.last < M.steps ? S.last + 1 : 1);

function fire(now: number, step = nextStep(now)): number {
  const finisher = step === M.steps;
  S.readyAt = now + (finisher ? M.recoveryMs : M.cooldownMs);
  S.windowEndsAt = now + M.windowMs;
  S.last = finisher ? 0 : step;
  S.lastSwingAt = now;
  S.lastSwingStep = step;
  S.walkUntil = now + (finisher ? FINISHER_WALK_MS : SWING_WALK_MS);
  S.walkMult = finisher ? FINISHER_WALK_MULT : SWING_WALK_MULT;
  // A live press past the cooldown answers a buffered one a slow frame never took: kept, it fired a cooldown later
  // and dropped every press in its buffer window.
  S.buffered = false;
  return step;
}

/** What a press did, and the string step it is. */
export interface Press { readonly action: 'fire' | 'buffer' | 'drop'; readonly step: number }
// Shared results, so a press allocates nothing.
const result = (action: Press['action'], step: number): Press => Object.freeze({ action, step });
const STEPS = [1, 2, 3, 4, 5];
const DROP = result('drop', 0);
// by step, from 1
const FIRE = [DROP, ...STEPS.map((n) => result('fire', n))];
const BUFFER = [DROP, ...STEPS.map((n) => result('buffer', n))];

/** What a press at `now` does (no side effect): 'fire' now, 'buffer' until readyAt, or 'drop'. */
function classify(now: number): Press['action'] {
  if (now >= S.readyAt) return 'fire';
  const left = S.readyAt - now;
  if (left > 0 && left <= BUFFER_MS && !S.buffered) return 'buffer';
  return 'drop';
}

/** The player pressed the light attack at `now`. */
export function pressSwing(now: number): Press {
  const kind = classify(now);
  if (kind === 'fire') return FIRE[fire(now)];
  if (kind === 'buffer') {
    S.buffered = true;
    return BUFFER[nextStep(S.readyAt)];
  }
  return DROP;
}

/**
 * Called every frame: a buffered press fires once its cooldown has run, as the step pressSwing promised it, the string's
 * step when the cooldown ran out. A frame that takes it later than that (a long frame, a stall) does not move it: past
 * the window, a step read at the frame's own time would restart a string the press was made inside. Returns the step it
 * fired as, or 0.
 */
export function takeBufferedSwing(now: number): number {
  if (!S.buffered || now < S.readyAt) return 0;
  S.buffered = false;
  return fire(now, nextStep(S.readyAt));
}

/** The step a press at `now` WOULD fire or buffer as, with no side effect; 0 for a press that would drop. */
export function peekStep(now: number): number {
  const kind = classify(now);
  if (kind === 'fire') return nextStep(now);
  if (kind === 'buffer') return nextStep(S.readyAt);
  return 0;
}

/**
 * A dodge started at `now`: the buffer and the walk slow are dropped, and an OPEN window restarts (the step is kept),
 * so a dodge mid-string keeps it alive. A lapsed window is not revived: a dodge seconds after step 2 must not make the
 * next click a finisher.
 */
export function cancelIntoDodge(now: number) {
  S.buffered = false;
  S.walkUntil = 0;
  S.walkMult = 1;
  S.cancelAt = now;
  if (now <= S.windowEndsAt) S.windowEndsAt = now + M.windowMs;
}

/**
 * The string ends: the next swing is step 1 and any buffered press is dropped (lost input, a beast form, death). With
 * `now`, a heavy was thrown at `now`, so no light swing lands within SWING_COOLDOWN_MS of it.
 */
export function endString(now = 0) {
  S.last = 0;
  S.buffered = false;
  if (now > 0) S.readyAt = Math.max(S.readyAt, now + M.cooldownMs);
}

/**
 * triggerMeleeAttack's gate (player/swing.ts): does a press swing now, and as which string step?
 *   heavy        a charged release (the human sword's only)
 *   form         a beast form is active
 *   bufferedStep a press the string buffered earlier: it has been through the string already, so it skips the rest
 *   heavyHeld    a heavy is charging (heavyAttack.isHeavyHeld): the arm is drawn back, no light swing
 *   moves        the weapon in hand (game/weapons.js); a new one starts its string at 1, whatever the last one was on
 *   refused      heavyAttack.meleeRefusal's verdict for a form's swing, which keeps its own cooldown
 * A heavy or a form's swing ENDS THE STRING AT `now`, holding the next light swing SWING_COOLDOWN_MS, because the light
 * path consults only the string's readyAt: a form's swing that stamped only the controller's lastAttackTime would let
 * the first human light swing after a form ended land inside the 300 ms cooldown. Returns the string step (1 to
 * moves.steps) of a light swing, 0 for a heavy or a form's swing, -1 for no swing.
 */
export function gateSwing(now: number, { heavy = false, form = false, bufferedStep = 0, heavyHeld = false, refused = null, moves = SWORD_MOVES }: {
  heavy?: boolean; form?: boolean; bufferedStep?: number; heavyHeld?: boolean; refused?: ReturnType<typeof meleeRefusal>; moves?: Moves;
} = {}): number {
  if (moves !== M) {
    M = moves;
    S.last = 0;
  }
  if (!heavy && !form) {
    if (bufferedStep) return bufferedStep;
    if (heavyHeld) return -1;
    const press = pressSwing(now);
    return press.action === 'fire' ? press.step : -1;
  }
  if (refused) return -1;
  endString(now);
  return 0;
}

/** The walk multiplier the string applies at `now` (1 when no swing is being thrown). */
export function stringWalkMult(now: number): number {
  return now < S.walkUntil ? S.walkMult : 1;
}

/** The swing's cone and weight for string step `step`; step 0 (a beast form's swing) is the light cone. */
export function swingShape(step: number, moves = M): Shape {
  return moves.shapes[step] || moves.shapes[1];
}

/** The FPV hand's sweep for string step `step`: the arc alternates, and the finisher is wider and longer. */
export function slashSweep(step: number, moves = M): Sweep {
  return moves.sweeps[step - 1] || moves.sweeps[0];
}

/** The hand's own record of the swing it plays (render/playerRender.jsx). */
export interface SwingLatch { startS: number | null; sweep: Sweep; melee: boolean }

/**
 * The FPV hand's swing this frame: the sweep it plays, or null when the hand is not swinging. `latch` is the hand's
 * own { startS, sweep, melee } record, `startS` the swing's start on the hand's clock (attackStartTime), `isMelee`
 * whether the attack in progress is a melee swing, `nowMs` performance.now() and `elapsedS` the time since startS.
 * The press stamps the string at once and the hand's clock stamps the start a frame or two later, so the sweep and
 * whether it is a melee swing are chosen once, the first frame a start is seen, and held until elapsedS passes the
 * sweep: read every frame on the press's clock, a step-2 sweep flipped to step 1's in its last frames, and the
 * controller's timer that clears the attack type cut the finisher short.
 */
export function handSwing(latch: SwingLatch, startS: number, isMelee: boolean, nowMs: number, elapsedS: number): Sweep | null {
  if (latch.startS !== startS) {
    latch.startS = startS;
    latch.melee = isMelee;
    const s = slashSweep(S.lastSwingStep);
    latch.sweep = S.lastSwingStep && nowMs - S.lastSwingAt <= 1000 * s.durationS ? s : slashSweep(1);
  }
  return latch.melee && elapsedS < latch.sweep.durationS ? latch.sweep : null;
}

/** The live state, for the DEV hook (which copies it) and the hand. Read-only. */
export function readString() {
  return S;
}

/** @internal Test seam: resets module state between cases. */
export function _resetStringForTest() {
  M = SWORD_MOVES;
  S.last = 0;
  S.readyAt = 0;
  S.windowEndsAt = 0;
  S.buffered = false;
  S.lastSwingAt = 0;
  S.lastSwingStep = 0;
  S.cancelAt = 0;
  S.walkUntil = 0;
  S.walkMult = 1;
}
