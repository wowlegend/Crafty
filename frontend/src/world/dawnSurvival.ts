// dawnSurvival.ts — the pure dawn-transition decision: does this dawn credit a survived night, and what
// HUD message does it show? Extracted from survivalSystem.js's isDay-edge effect. The load-bearing
// invariant: the survive_nights quest is credited EXACTLY ONCE per genuinely-survived night. nightCount is
// bumped at nightfall, so it equals the night just survived; grantDawnReward guards once-per-night
// INTERNALLY (persisted lastRewardedNight) and returns its descriptor ONLY when it actually granted (null
// on a re-fired transition / hook remount / mid-run reload). Crediting the quest is therefore gated on that
// descriptor, NOT on nightCount>0 — otherwise a duplicate dawn double-counts the quest. grantDawnReward is
// injected (it has the grant side effect); this module owns only the DECISION + notice.
import type { dawnReward } from '../game/dayNight.ts';
import type { Line } from '../i18n/i18n.ts';
import type { NoticeVars } from '../store/gameState.ts';

type Reward = Pick<ReturnType<typeof dawnReward>, 'xp' | 'coins' | 'lootRarity'> & Partial<Pick<ReturnType<typeof dawnReward>, 'lootItem'>>;
// The dawn loot's name by its rarity (game/dayNight.ts DAWN_LOOT_BY_RARITY), as a dictionary key.
const DAWN_LOOT_KEYS: Readonly<Record<Reward['lootRarity'], Line>> = { rare: 'loot.dawn.rare', epic: 'loot.dawn.epic', legendary: 'loot.dawn.legendary' };

export function resolveDawn<R extends Reward>(nightCount: number, grantDawnReward: (night: number) => R | null): { reward: R | null; creditSurvivedNight: boolean; notice: { key: Line; vars?: NoticeVars } } {
  const survived = nightCount;
  const reward = survived > 0 ? grantDawnReward(survived) : null;
  return {
    reward,
    creditSurvivedNight: !!reward, // fire onNightSurvived IFF the reward actually granted (once-per-night)
    notice: reward?.lootItem === null ? { key: 'notice.dawnReward.out', vars: { xp: reward.xp, coins: reward.coins } } : reward
      // The morning after a blood moon pays no coins: its monsters carried them (game/dayNight.js dawnReward).
      ? { key: reward.coins ? 'notice.dawnReward' : 'notice.blood.reward', vars: { xp: reward.xp, coins: reward.coins, item: { key: DAWN_LOOT_KEYS[reward.lootRarity] } } }
      : { key: 'notice.dawn' },
  };
}
