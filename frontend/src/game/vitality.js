// vitality.js — health that comes back on calm (W3-A task script, unit V2). PURE: the 2 Hz timer that applies it is in
// GameSystems.jsx, and it reads the stance and the world clock it is handed.
//
// The First Night's player has no potion economy yet, so a fight's cost has to come back between fights or the second
// wave meets a player the first one already spent. Regeneration waits for calm, not for a timer alone: the stance is not
// engaged (no threat within its radius in the last CALM_MS, game/combatStance.js) and no hit has landed for CALM_REGEN_MS
// of WORLD time (a pause or a hitstop does not count toward it, so a held world is not a free heal).

/** World time with no hit before health starts coming back, ms. */
export const CALM_REGEN_MS = 4000;
/** Health back per step, and the step's period: 6 HP a second. */
export const REGEN_HP = 3;
export const REGEN_PERIOD_MS = 500;

/**
 * True when the player is calm: `stance` (getStance()) is not engaged, and `lastHurtAt` (the store's world-clock stamp
 * of the last landed hit, null for none) is CALM_REGEN_MS or more before `now`.
 */
export function isCalm(stance, lastHurtAt, now) {
  if (stance?.engaged) return false;
  if (lastHurtAt == null || !Number.isFinite(lastHurtAt)) return true;
  return now - lastHurtAt >= CALM_REGEN_MS;
}

/**
 * The health one step gives back, from the store's `{ isAlive, playerHealth, maxHealth }`: REGEN_HP, never past the
 * maximum, and 0 for a dead player or a full bar.
 */
export function regenStep({ isAlive, playerHealth, maxHealth } = {}) {
  if (isAlive === false || !(playerHealth > 0) || !(maxHealth > playerHealth)) return 0;
  return Math.min(REGEN_HP, maxHealth - playerHealth);
}
