// tally.ts: counting what the player wins from a blood moon (game/bloodTally.ts holds it), and telling them at dawn.
import type { NoticeKind, NoticeVars } from '../store/gameState.ts';
import { NO_TALLY, type Tally } from '../game/bloodTally.ts';
import type { Line } from '../i18n/i18n.ts';

type Counted = { bloodTally?: Tally; nightCount: number };

/** The tally of the last night to fall (`state` is the store's): empty until the player fells something in it. */
export const tallyOf = (state: Counted): Tally => (state.bloodTally?.night === state.nightCount ? state.bloodTally : NO_TALLY);

/** The tally after one more of its monsters, worth `coins` and `crates`. */
export function tallied(state: Counted, coins: number, crates: number): Tally {
  const was = tallyOf(state);
  return { night: state.nightCount, felled: was.felled + 1, coins: was.coins + coins, crates: was.crates + crates };
}

export interface Notice { key: Line; type?: NoticeKind; vars?: NoticeVars }
/** What the morning after a blood moon says of the player's own night: a notification's key and vars, and its kind where it
 *  is good news. */
export function tallyNotice({ felled, coins, crates }: Tally): Notice {
  if (!felled) return { key: 'notice.blood.dawnNone' };
  if (!crates) return { key: 'notice.blood.dawnNoCrate', type: 'reward', vars: { felled, coins } };
  return { key: 'notice.blood.dawn', type: 'reward', vars: { felled, coins, crates: { key: crates === 1 ? 'blood.crates.one' : 'blood.crates.other', vars: { n: crates } } } };
}
