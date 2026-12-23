// hearthLend.js — the Hearth lends the roar (W3-A R1): on night 1, as wave 3 is placed, a lit Hearth fills the ember bar
// for a player who has the roar but not the fire for it, so the first siege's hardest wave meets the beast at least once.
// Night 1 only: from night 2 the bar is the player's to earn (dawn empties it, game/ember.js). Pure, so its truth table
// is driven whole in hearthLend.test.js; the siege director (night/siegeRun.js) asks it once per night.
import type { GameState } from '../store/gameState.ts';
import { EMBER_MAX } from '../game/ember.ts';

/** The wave (1-based, as EVENTS.siegeWave names it) whose placement the Hearth lends at. */
export const LEND_WAVE = 3;
/** The notice the lend raises (night/nightStrings.js). */
export const LEND_NOTICE = 'notice.hearthLends';

/** Whether the Hearth lends the roar now: night 1, the roar learned, the Hearth lit with flame, and the bar not full. */
export function lendsRoar({ night, unlockedTalents, hearthLit, hearthFlame, ember }: Pick<GameState, 'unlockedTalents' | 'hearthLit' | 'hearthFlame' | 'ember'> & { night: number }): boolean {
  return night === 1
    && (unlockedTalents?.wildheart_roar ?? 0) > 0
    && hearthLit === true && hearthFlame > 0
    && ember < EMBER_MAX;
}

/** The store patch the lend writes: a full bar. */
export const lendPatch = () => ({ ember: EMBER_MAX });
