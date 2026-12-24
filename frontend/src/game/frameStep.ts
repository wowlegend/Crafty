// frameStep.ts: the longest slice of time anything in the world moves by in one frame, the same for the player, the monsters and the rest. A longer
// frame, a stall or a slow machine, runs the whole game slower. When the monsters alone were capped, one stall let the player outrun a fight.
// Lower would slow the game below ten frames a second, and gain nothing: the player is swept and arrows are sliced, so neither goes through a wall.
export const MAX_FRAME_STEP_SEC = 0.25;

/** The frame's step, seconds; 0 for a delta that is negative or no number. */
export function frameStep(delta: number): number {
  return delta > 0 ? Math.min(delta, MAX_FRAME_STEP_SEC) : 0;
}

/** One tick of something that runs every `minTickS` seconds: its length, or 0 when it is not due. What a tick does not take is kept for the next. */
export function takeTick(acc: { current: number }, minTickS: number): number {
  if (!(acc.current >= minTickS)) return 0;
  const tick = Math.min(acc.current, MAX_FRAME_STEP_SEC);
  acc.current -= tick;
  return tick;
}
