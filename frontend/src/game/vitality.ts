// vitality.ts: health that comes back when things are calm: no threat near (game/combatStance.ts), and no hit for CALM_REGEN_MS of the world's time. It is
// paid by the time a tick covers and not by the tick: on a slow machine timers fire late, and a fixed step healed at a third of the rate.

import type { Stance } from './stanceState.ts';

type Fighting = Pick<Stance, 'engaged'> | null | undefined;

/** World time with no hit before health starts coming back, ms. */
export const CALM_REGEN_MS = 4000;
/** Health back a second of calm world time. */
export const REGEN_HP_PER_S = 6;
/** How often the timer credits it, ms. */
export const REGEN_PERIOD_MS = 500;
/** The most one tick is paid for, ms: a page that stood still is not healed in one lump. */
export const MAX_SPAN_MS = 2000;

/** Whether the player is calm: `lastHurtAt` is when the last hit landed, or null. */
export function isCalm(stance: Fighting, lastHurtAt: number | null | undefined, now: number): boolean {
  if (stance?.engaged) return false;
  if (lastHurtAt == null || !Number.isFinite(lastHurtAt)) return true;
  return now - lastHurtAt >= CALM_REGEN_MS;
}

/** One tick: the whole health earned from `last` to `now`, and the fraction kept for the next in `carry`. */
export function regenTick(carry: number, { now, last, lastHurtAt, stance, isAlive, playerHealth, maxHealth }: {
  now: number; last: number | null | undefined; lastHurtAt: number | null | undefined; stance: Fighting; isAlive?: boolean; playerHealth: number; maxHealth: number;
}): { hp: number; carry: number } {
  if (stance?.engaged || isAlive === false || !(playerHealth > 0) || !(maxHealth > playerHealth)) return { hp: 0, carry: 0 };
  if (last == null || !Number.isFinite(last)) return { hp: 0, carry };
  const calmFrom = lastHurtAt != null && Number.isFinite(lastHurtAt) ? lastHurtAt + CALM_REGEN_MS : -Infinity;
  const span = Math.min(now - Math.max(last, calmFrom), MAX_SPAN_MS);
  if (!(span > 0)) return { hp: 0, carry };
  const earned = carry + (span * REGEN_HP_PER_S) / 1000;
  const whole = Math.floor(earned);
  const room = maxHealth - playerHealth;
  if (whole >= room) return { hp: room, carry: 0 };
  return { hp: whole, carry: earned - whole };
}
