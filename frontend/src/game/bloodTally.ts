// bloodTally.ts — what the player at this browser has won from the blood moon that is up: how many of its monsters they
// felled, and the coins and crates those dropped. Plain numbers in the store under `bloodTally`, one player's own (never
// shared with friends), marked with the night they belong to: the next nightfall makes them last time's by itself.
import type { NoticeKind } from '../store/gameState.ts';
import { isPlainObject } from './saveSchema.ts';

export interface Tally { night: number; felled: number; coins: number; crates: number }
type Counted = { bloodTally?: Tally; nightCount: number };

export const NO_TALLY: Readonly<Tally> = Object.freeze({ night: 0, felled: 0, coins: 0, crates: 0 });

const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** A saved tally, or an empty one. */
export function liveTally(saved: unknown): Tally {
  if (!isPlainObject(saved)) return NO_TALLY;
  const s: { [K in keyof Tally]?: unknown } = saved;
  return { night: whole(s.night), felled: whole(s.felled), coins: whole(s.coins), crates: whole(s.crates) };
}

/** The tally of the last night to fall (`state` is the store's): empty until the player fells something in it. */
export const tallyOf = (state: Counted): Tally => (state.bloodTally?.night === state.nightCount ? state.bloodTally : NO_TALLY);

/** The tally after one more of its monsters, worth `coins` and `crates`. */
export function tallied(state: Counted, coins: number, crates: number): Tally {
  const was = tallyOf(state);
  return { night: state.nightCount, felled: was.felled + 1, coins: was.coins + coins, crates: was.crates + crates };
}

export interface Notice { key: string; type?: NoticeKind; vars?: Record<string, unknown> }
/** What the morning after a blood moon says of the player's own night: a notification's key and vars, and its kind where it
 *  is good news. */
export function tallyNotice({ felled, coins, crates }: Tally): Notice {
  if (!felled) return { key: 'notice.blood.dawnNone' };
  if (!crates) return { key: 'notice.blood.dawnNoCrate', type: 'reward', vars: { felled, coins } };
  return { key: 'notice.blood.dawn', type: 'reward', vars: { felled, coins, crates: { key: crates === 1 ? 'blood.crates.one' : 'blood.crates.other', vars: { n: crates } } } };
}
