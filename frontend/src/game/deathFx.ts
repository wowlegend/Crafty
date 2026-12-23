/**
 * A mob's death. The kill pays at once (XP, sparks, the kill bus); the body then falls for DEATH_FALL_MS, lies a moment,
 * and shrinks into the ground over the last FADE_MS of DEATH_DISSOLVE_MS, when the corpse sweep removes it. `t` in [0, 1] is
 * windupRamp(now, dyingUntil, DEATH_DISSOLVE_MS). Pure.
 */
export const DEATH_FALL_MS = 1050;
export const DEATH_DISSOLVE_MS = 1600;
const FADE_MS = 280;
const TOPPLE_MS = 420;

/**
 * The whole-body pose at `t`: `scale` holds at 1 until the fade; `tip` (radians) topples a body that has no death clip of
 * its own, with a small bounce.
 */
export function dissolvePose(t: number): { scale: number; tip: number } {
  const e = t < 0 ? 0 : t > 1 ? 1 : t;
  const ms = e * DEATH_DISSOLVE_MS;
  const f = Math.max(0, (ms - (DEATH_DISSOLVE_MS - FADE_MS)) / FADE_MS);
  const u = Math.min(1, ms / TOPPLE_MS);
  const after = (ms - TOPPLE_MS) / 160;
  const bounce = after > 0 && after < 1 ? Math.sin(after * Math.PI) * 0.1 : 0;
  return { scale: 1 - f * f, tip: (Math.PI / 2) * (u * u * u - bounce) };
}
