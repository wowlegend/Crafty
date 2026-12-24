// beastTransform.ts: the roar that turns the player into a beast, as steps of one state: held, it charges; charged, it turns them; the form ends
// by its time or by another roar, and then rests. Whether the player IS a beast the store knows; this holds the charge and the times.
// player/roar.ts asks it every frame and does what it answers.
export const ANTICIPATION_SEC = 0.45; // the roar is held this long
export const FORM_DURATION_SEC = 14;
export const COOLDOWN_SEC = 1.5; // from the form's end to the next roar

/** Times in seconds. */
export interface TransformState { charging: boolean; chargeStart: number; activeSince: number; cooldownUntil: number }
/** What a tick reads: `roar` held, `roarEdge` pressed this frame, `active` the input live. `canEnter` is every gate but the price, `canPay` the
 *  price, and `formDurationSec` the form's length as the player is equipped now. */
export interface TransformTick {
  isBeast: boolean;
  roar: boolean;
  roarEdge: boolean;
  active: boolean;
  alive: boolean;
  now: number;
  canEnter: boolean;
  canPay: boolean;
  formDurationSec: number;
}
export type TransformAction = 'none' | 'startCharge' | 'short' | 'cancel' | 'unpaid' | 'enter' | 'exitTimer' | 'exitManual';

export function makeTransformState(): TransformState {
  return { charging: false, chargeStart: 0, activeSince: 0, cooldownUntil: 0 };
}

/** One bar of ember pays for every beast verb, so the price is asked at both ends: a press it alone refuses is 'short', and a charge whose price
 *  something else has spent since is 'unpaid'. Neither starts anything. */
export function decideTransform(sm: TransformState, ctx: TransformTick): { sm: TransformState; action: TransformAction } {
  const out = { ...sm };

  if (ctx.isBeast) {
    out.charging = false;
    if (ctx.now - sm.activeSince >= ctx.formDurationSec) { out.cooldownUntil = ctx.now + COOLDOWN_SEC; return { sm: out, action: 'exitTimer' }; }
    if (ctx.roarEdge) { out.cooldownUntil = ctx.now + COOLDOWN_SEC; return { sm: out, action: 'exitManual' }; }
    return { sm: out, action: 'none' };
  }

  if (sm.charging) {
    if (!ctx.alive || !ctx.active || !ctx.roar) { out.charging = false; return { sm: out, action: 'cancel' }; }
    if (ctx.now - sm.chargeStart >= ANTICIPATION_SEC) {
      out.charging = false;
      if (!ctx.canEnter) return { sm: out, action: 'cancel' };
      if (!ctx.canPay) return { sm: out, action: 'unpaid' };
      out.activeSince = ctx.now;
      return { sm: out, action: 'enter' };
    }
    return { sm: out, action: 'none' };
  }

  if (ctx.roarEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canEnter) {
    if (!ctx.canPay) return { sm: out, action: 'short' };
    out.charging = true;
    out.chargeStart = ctx.now;
    return { sm: out, action: 'startCharge' };
  }

  return { sm: out, action: 'none' };
}
