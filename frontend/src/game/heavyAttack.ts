// heavyAttack.ts: hold to charge. A tap is a light swing, thrown on the press. Kept down past HEAVY_HOLD_MS the button begins a charge, and
// let go once that has run HEAVY_CHARGE_MS it throws the heavy. Times are the real clock's: a hitstop must not stretch a hold.
import type { PressSource } from '../store/gameState.ts';

/** Held this long (ms) before the charge begins: a deliberate hold, not a slow click. */
export const HEAVY_HOLD_MS = 280;
/** The charge, ms. */
export const HEAVY_CHARGE_MS = 420;
/** Walk speed while charging. */
export const HEAVY_WALK_MULT = 0.55;

let pressedAt = 0; // 0 = nothing held
let pressedBy: PressSource | null = null; // which input holds the charge

/** When the input happened, not when its handler ran: a lift 40 ms after its press, handled behind a stall of a second, was read as a charged
 *  hold. An event's `timeStamp` is on performance.now's clock; one that cannot be (0, or later than `now`) leaves the handler's time. */
function inputTime(stamp: number | undefined, now: number): number {
  return stamp !== undefined && stamp > 0 && stamp <= now ? stamp : now;
}

/** `source` went down. A second press while one is held (a key repeating, T tapped in a mouse hold) is ignored. `at` is the event's own time. */
export function pressHeavy(now: number, source: PressSource = 'mouse', at?: number) {
  if (pressedAt === 0) {
    pressedAt = inputTime(at, now) || 1;
    pressedBy = source;
  }
}

/** Is the button held? While it is, the arm is drawn back and no light swing goes. */
export function isHeavyHeld() {
  return pressedAt !== 0;
}

/** The charge so far, in [0, 1]: 0 until HEAVY_HOLD_MS, 1 once ready. */
export function heavyChargeLevel(now: number): number {
  if (pressedAt === 0) return 0;
  const t = now - pressedAt - HEAVY_HOLD_MS;
  return t <= 0 ? 0 : Math.min(1, t / HEAVY_CHARGE_MS);
}

/** Is a heavy ready to throw? */
export function isHeavyReady(now: number): boolean {
  return pressedAt !== 0 && now - pressedAt >= HEAVY_HOLD_MS + HEAVY_CHARGE_MS;
}

/** `source` came up: true when the charge was ready. Only the input that holds it ends the hold. `at` is the event's own time. */
export function releaseHeavy(now: number, source: PressSource = 'mouse', at?: number): boolean {
  if (pressedAt === 0 || source !== pressedBy) return false;
  const ready = isHeavyReady(inputTime(at, now));
  pressedAt = 0;
  pressedBy = null;
  return ready;
}

/** A dodge, death or lost input drops the charge; the release then throws nothing. */
export function cancelHeavy() {
  pressedAt = 0;
  pressedBy = null;
}

/** The walk slows while charging, never on a tap. */
export function heavyWalkMult(now: number): number {
  return pressedAt !== 0 && now - pressedAt > HEAVY_HOLD_MS ? HEAVY_WALK_MULT : 1;
}
