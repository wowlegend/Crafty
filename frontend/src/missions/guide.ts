// guide.ts: help for whoever is stuck. Inside a mission nothing points the way until the same step has stood for a while;
// then the compass and the line under it show where it wants doing.
import type { Flat } from '../types/place.ts';

/** How long a player looks for themselves first, and in the first mission of all, where everything is new. */
export const STUCK_MS = 25000, FIRST_STUCK_MS = 12000;

export function makeGuide(now: () => number, ms = STUCK_MS) {
  let step: string | null = null, since = now();
  return {
    /** Asked a few times a second: where `goal` is done, once it has gone undone too long. */
    help(goal: string | null, where: () => Flat | null): Flat | null {
      if (goal !== step) { step = goal; since = now(); }
      return goal && now() - since > ms ? where() : null;
    },
    reset() { step = null; },
  };
}
