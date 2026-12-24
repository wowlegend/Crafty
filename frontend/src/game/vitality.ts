// vitality.ts — health that comes back on calm (W3-A task script, unit V2). PURE: the 2 Hz timer that applies it is in
// systems/useVitality.ts, and it reads the stance and the world clock it is handed.
//
// The First Night's player has no potion economy yet, so a fight's cost has to come back between fights or the second
// wave meets a player the first one already spent. Regeneration waits for calm, not for a timer alone: the stance is not
// engaged (no threat within its radius in the last CALM_MS, game/combatStance.js) and no hit has landed for CALM_REGEN_MS
// of WORLD time (a pause or a hitstop does not count toward it, so a held world is not a free heal).
//
// The health is credited by the world time each tick covers, not a fixed amount a tick: a page whose frames run long
// fires its timers late (on CI's software GPU a 500 ms interval came every 1 to 2 s), and a fixed step then healed at
// a third of the rate. A tick credits at most MAX_SPAN_MS, so a main thread stalled for longer is not paid in one lump.

import type { Stance } from './stanceState.ts';

type Fighting = Pick<Stance, 'engaged'> | null | undefined;

/** World time with no hit before health starts coming back, ms. */
export const CALM_REGEN_MS = 4000;
/** Health back a second of calm world time. */
export const REGEN_HP_PER_S = 6;
/** How often the timer credits it, ms. */
export const REGEN_PERIOD_MS = 500;
/** The most world time one tick credits, ms. */
export const MAX_SPAN_MS = 2000;

/**
 * True when the player is calm: `stance` (getStance()) is not engaged, and `lastHurtAt` (the store's world-clock stamp
 * of the last landed hit, null for none) is CALM_REGEN_MS or more before `now`. regenTick applies the same rule by
 * span; the talk verb's healer (input/talk.js) and the first-night LANDED probe read it.
 */
export function isCalm(stance: Fighting, lastHurtAt: number | null | undefined, now: number): boolean {
  if (stance?.engaged) return false;
  if (lastHurtAt == null || !Number.isFinite(lastHurtAt)) return true;
  return now - lastHurtAt >= CALM_REGEN_MS;
}

/**
 * One tick of regeneration: the whole HP the calm world time from `last` (the previous tick's world time, null for
 * none) to `now` earns at REGEN_HP_PER_S, with `carry` the fraction earlier ticks left over. Calm starts CALM_REGEN_MS
 * after `lastHurtAt`, so a tick that straddles that moment credits only the part after it. Returns { hp, carry }: 0 and
 * no carry for an engaged stance, a dead player or a full bar; `hp` never takes health past `maxHealth`.
 */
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
