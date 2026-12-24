// meleeString.ts: the light attack as a string that ends in a finisher, for the blows the new fight does not land: from a saddle, in the
// water, in a beast's body. A swing begun soon after the last one goes on with the string, and the last is wider and harder, with a pause
// after it. A press a moment too early is kept and fires when the cooldown ends. A dodge keeps the string alive; lost input, a form, death
// or a thrown heavy ends it. The weapon in hand sets the numbers (game/weapons.ts). Times are performance.now's, so a hitstop does not
// stretch a string.
import { SWORD_MOVES, type Moves, type Shape, type Sweep } from './weapons.ts';

/** The plain sword's cooldown, ms. */
export const SWING_COOLDOWN_MS = SWORD_MOVES.cooldownMs;
/** A press with this much cooldown left, or less, is buffered and fires when the cooldown ends. */
const BUFFER_MS = 200;
/** The walk slows while a swing is thrown: 0.6 for 120 ms after a light swing, 0.4 for 220 ms after a finisher. */
const SWING_WALK_MULT = 0.6;
const SWING_WALK_MS = 120;
const FINISHER_WALK_MULT = 0.4;
const FINISHER_WALK_MS = 220;

// `last` is the string's step so far (0 for none, and after a finisher), `lastSwingStep` that of the last swing fired.
const S = {
  last: 0,
  readyAt: 0,
  windowEndsAt: 0,
  buffered: false,
  lastSwingAt: 0,
  lastSwingStep: 0,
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
  // A live press past the cooldown answers a buffered one that a slow frame never took.
  S.buffered = false;
  return step;
}

/** A press: the step it fires as, or -1; one a moment too early is kept (takeBufferedSwing). */
function press(now: number): number {
  if (now >= S.readyAt) return fire(now);
  if (S.readyAt - now <= BUFFER_MS) S.buffered = true;
  return -1;
}

/** Every frame: a buffered press fires once its cooldown has run, as the step it was promised however late the frame. Returns it, or 0. */
export function takeBufferedSwing(now: number): number {
  if (!S.buffered || now < S.readyAt) return 0;
  S.buffered = false;
  return fire(now, nextStep(S.readyAt));
}

/** The step a press at `now` would fire as, or be kept as, with no side effect; 0 for one that would do nothing. */
export function peekStep(now: number): number {
  if (now >= S.readyAt) return nextStep(now);
  return S.readyAt - now <= BUFFER_MS && !S.buffered ? nextStep(S.readyAt) : 0;
}

/** A dodge drops a buffered press and the slowed walk, and gives an OPEN string its time again. A lapsed one stays lapsed. */
export function cancelIntoDodge(now: number) {
  S.buffered = false;
  S.walkUntil = 0;
  S.walkMult = 1;
  if (now <= S.windowEndsAt) S.windowEndsAt = now + M.windowMs;
}

/** The string ends, a buffered press with it. With `now`, a heavy or a beast's blow was thrown then, and the next light swing waits. */
export function endString(now = 0) {
  S.last = 0;
  S.buffered = false;
  if (now > 0) S.readyAt = Math.max(S.readyAt, now + M.cooldownMs);
}

/**
 * Does a press swing now, and as which step of the string? A light swing's step, 0 for a heavy or a form's swing, -1 for none.
 *   bufferedStep  a press the string kept, which has been through all this already
 *   heavyHeld     a heavy is charging: the arm is drawn back
 *   refused       a form's swing keeps a cooldown of its own
 */
export function gateSwing(now: number, { heavy = false, form = false, bufferedStep = 0, heavyHeld = false, refused = false, moves = SWORD_MOVES }: {
  heavy?: boolean; form?: boolean; bufferedStep?: number; heavyHeld?: boolean; refused?: boolean; moves?: Moves;
} = {}): number {
  if (moves !== M) {
    M = moves;
    S.last = 0;
  }
  if (!heavy && !form) {
    if (bufferedStep) return bufferedStep;
    if (heavyHeld) return -1;
    return press(now);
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

/** The hand's sweep for a step. */
export function slashSweep(step: number, moves = M): Sweep {
  return moves.sweeps[step - 1] || moves.sweeps[0];
}

/** The hand's own record of the swing it plays (render/playerRender.tsx). */
export interface SwingLatch { startS: number | null; sweep: Sweep; melee: boolean }

/**
 * The hand's swing this frame, or null. The press stamps the string at once and the hand sees its start a frame or two later (`startS`, on
 * its own clock), so the sweep is chosen once, the first frame a start is seen, and held to its end: read anew every frame it flipped to
 * another step's near the end.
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

/** For the tests: as at the start. */
export function _resetStringForTest() {
  M = SWORD_MOVES;
  S.last = 0;
  S.readyAt = 0;
  S.windowEndsAt = 0;
  S.buffered = false;
  S.lastSwingAt = 0;
  S.lastSwingStep = 0;
  S.walkUntil = 0;
  S.walkMult = 1;
}
