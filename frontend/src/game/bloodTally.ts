// bloodTally.ts: what the player here has won from the blood moon that is up. One player's own, never shared with friends, and marked with its
// night, so that the next nightfall makes it last time's by itself. night/tally.ts counts and tells it.
import { isPlainObject } from './saveSchema.ts';

export interface Tally { night: number; felled: number; coins: number; crates: number }

export const NO_TALLY: Readonly<Tally> = Object.freeze({ night: 0, felled: 0, coins: 0, crates: 0 });

const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** A saved tally, or an empty one. */
export function liveTally(saved: unknown): Tally {
  if (!isPlainObject(saved)) return NO_TALLY;
  const s: { [K in keyof Tally]?: unknown } = saved;
  return { night: whole(s.night), felled: whole(s.felled), coins: whole(s.coins), crates: whole(s.crates) };
}
