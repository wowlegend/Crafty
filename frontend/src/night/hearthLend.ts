// hearthLend.ts: on night 1, as wave 3 is placed, a lit Hearth fills the ember bar, so the first siege's hardest wave meets the beast at
// least once. From night 2 the bar is the player's to earn (game/ember.ts).
import type { GameState } from '../store/gameState.ts';
import { EMBER_MAX } from '../game/ember.ts';

/** The wave (1-based, as EVENTS.siegeWave names it) whose placement the Hearth lends at. */
export const LEND_WAVE = 3;
export const LEND_NOTICE = 'notice.hearthLends';

/** Whether the Hearth lends the roar now: night 1, the Hearth lit with flame, and the bar not full. */
export function lendsRoar({ night, hearthLit, hearthFlame, ember }: Pick<GameState, 'hearthLit' | 'hearthFlame' | 'ember'> & { night: number }): boolean {
  return night === 1
    && hearthLit === true && hearthFlame > 0
    && ember < EMBER_MAX;
}
