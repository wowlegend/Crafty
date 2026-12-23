// dawnSurvival.js — the pure dawn-transition decision: does this dawn credit a survived night, and what
// HUD message does it show? Extracted from survivalSystem.js's isDay-edge effect. The load-bearing
// invariant: the survive_nights quest is credited EXACTLY ONCE per genuinely-survived night. nightCount is
// bumped at nightfall, so it equals the night just survived; grantDawnReward guards once-per-night
// INTERNALLY (persisted lastRewardedNight) and returns its descriptor ONLY when it actually granted (null
// on a re-fired transition / hook remount / mid-run reload). Crediting the quest is therefore gated on that
// descriptor, NOT on nightCount>0 — otherwise a duplicate dawn double-counts the quest. grantDawnReward is
// injected (it has the grant side effect); this module owns only the DECISION + notice.
import { tallyNotice } from '../game/bloodTally.ts';

// The dawn loot's name by its rarity (game/dayNight.js DAWN_LOOT_BY_RARITY), as a dictionary key.
const DAWN_LOOT_KEYS = Object.freeze({ rare: 'loot.dawn.rare', epic: 'loot.dawn.epic', legendary: 'loot.dawn.legendary' });

/** `tally` is the player's own count of a blood moon's night (game/bloodTally.ts), null after an ordinary one: that
 *  morning pays no coins, so it says what the night's fights did, last, where a single line shows it. */
export function resolveDawn(nightCount, grantDawnReward, tally = null) {
  const survived = nightCount;
  const reward = survived > 0 ? grantDawnReward(survived) : null;
  const item = reward && { key: DAWN_LOOT_KEYS[reward.lootRarity] };
  return {
    reward,
    creditSurvivedNight: !!reward, // fire onNightSurvived IFF the reward actually granted (once-per-night)
    /** @type {import('../game/bloodTally.ts').Notice[]} */
    notices: !reward ? [{ key: 'notice.dawn' }]
      : tally ? [{ key: 'notice.blood.reward', vars: { xp: reward.xp, item } }, tallyNotice(tally)]
        : [{ key: 'notice.dawnReward', vars: { xp: reward.xp, coins: reward.coins, item } }],
  };
}
