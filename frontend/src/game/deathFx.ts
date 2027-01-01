// deathFx.ts: a mob's death. The kill pays at once; the body then falls for DEATH_FALL_MS, and burns away (render/burnAway.ts) over the last BURN_MS of
// DEATH_DISSOLVE_MS, when it is taken out of the world. `t` is how far along that it is, 0 to 1.
export const DEATH_FALL_MS = 1050;
export const DEATH_DISSOLVE_MS = 1800;
const BURN_MS = 720;
const TOPPLE_MS = 420;

/**
 * The whole-body pose at `t`: `burnt` is how much of it has burned away; `tip` (radians) topples a body that has no death clip of
 * its own, with a small bounce.
 */
export function dissolvePose(t: number): { burnt: number; tip: number } {
  const e = t < 0 ? 0 : t > 1 ? 1 : t;
  const ms = e * DEATH_DISSOLVE_MS;
  const burnt = Math.max(0, (ms - (DEATH_DISSOLVE_MS - BURN_MS)) / BURN_MS);
  const u = Math.min(1, ms / TOPPLE_MS);
  const after = (ms - TOPPLE_MS) / 160;
  const bounce = after > 0 && after < 1 ? Math.sin(after * Math.PI) * 0.1 : 0;
  return { burnt, tip: (Math.PI / 2) * (u * u * u - bounce) };
}
