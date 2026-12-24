/** How long a tell is where nobody says otherwise, ms: a monster's own comes with it (its `windupMs`, game/mobMoves.ts). */
export const WINDUP_MS = 380;

/** How far a windup has come, 0 to 1: the mob coils and glows by it. 0 when there is none. */
export function windupRamp(now: number, windupUntil: number | undefined, windupMs = WINDUP_MS) {
  if (!windupUntil || windupMs <= 0) return 0;
  const remaining = windupUntil - now;
  if (remaining <= 0) return 1;
  if (remaining >= windupMs) return 0;
  return 1 - remaining / windupMs;
}
