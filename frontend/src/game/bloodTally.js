// bloodTally.js — what the player at this browser has won from the blood moon that is up: how many of its monsters they
// felled, and the coins and crates those dropped. Plain numbers in the store under `bloodTally`, one player's own (never
// shared with friends), marked with the night they belong to: the next nightfall makes them last time's by itself.
import { isPlainObject } from './saveSchema.js';

export const NO_TALLY = Object.freeze({ night: 0, felled: 0, coins: 0, crates: 0 });

const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** A saved tally, or an empty one. */
export const liveTally = (saved) => (isPlainObject(saved)
  ? { night: whole(saved.night), felled: whole(saved.felled), coins: whole(saved.coins), crates: whole(saved.crates) }
  : NO_TALLY);

/** The tally of the last night to fall (`state` is the store's): empty until the player fells something in it. */
export const tallyOf = (state) => (state.bloodTally?.night === state.nightCount ? state.bloodTally : NO_TALLY);

/** The tally after one more of its monsters, worth `coins` and `crates`. */
export function tallied(state, coins, crates) {
  const was = tallyOf(state);
  return { night: state.nightCount, felled: was.felled + 1, coins: was.coins + coins, crates: was.crates + crates };
}

/** What the morning after a blood moon says of the player's own night: a notification's key and vars, and its kind where it
 *  is good news. */
export function tallyNotice({ felled, coins, crates }) {
  if (!felled) return { key: 'notice.blood.dawnNone' };
  if (!crates) return { key: 'notice.blood.dawnNoCrate', type: 'reward', vars: { felled, coins } };
  return { key: 'notice.blood.dawn', type: 'reward', vars: { felled, coins, crates: { key: crates === 1 ? 'blood.crates.one' : 'blood.crates.other', vars: { n: crates } } } };
}
