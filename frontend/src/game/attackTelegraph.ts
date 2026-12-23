/** How long a tell is where nobody says otherwise, ms: a monster's own comes with it (its `windupMs`, game/mobMoves.ts). */
export const WINDUP_MS = 380;

/**
 * Windup progress in [0,1] for the render: 0 at the start of the windup, 1 at the strike moment.
 * Drives the anticipation pose (coil) + the emissive charge ramp on the mob. Returns 0 when there
 * is no active windup. RNG-free.
 */
export function windupRamp(now: number, windupUntil: number | undefined, windupMs = WINDUP_MS) {
  if (!windupUntil || windupMs <= 0) return 0;
  const remaining = windupUntil - now;
  if (remaining <= 0) return 1;
  if (remaining >= windupMs) return 0;
  return 1 - remaining / windupMs;
}
