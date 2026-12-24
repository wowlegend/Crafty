// dawnSurvival.ts: does this dawn count a night survived, and what does the HUD say? grantDawnReward guards once per night by itself and answers
// null on a dawn that comes twice (a reload, a remount), so the quest is credited on its answer and not on the night's number.
import type { dawnReward } from '../game/dayNight.ts';
import type { Line } from '../i18n/i18n.ts';
import type { NoticeVars } from '../store/gameState.ts';

type Reward = Pick<ReturnType<typeof dawnReward>, 'xp' | 'coins' | 'lootRarity'>;
// The dawn loot's name by its rarity (game/dayNight.ts DAWN_LOOT_BY_RARITY), as a dictionary key.
const DAWN_LOOT_KEYS: Readonly<Record<Reward['lootRarity'], Line>> = { rare: 'loot.dawn.rare', epic: 'loot.dawn.epic', legendary: 'loot.dawn.legendary' };

export function resolveDawn<R extends Reward>(nightCount: number, grantDawnReward: (night: number) => R | null): { reward: R | null; creditSurvivedNight: boolean; notice: { key: Line; vars?: NoticeVars } } {
  const survived = nightCount;
  const reward = survived > 0 ? grantDawnReward(survived) : null;
  return {
    reward,
    creditSurvivedNight: !!reward, // fire onNightSurvived IFF the reward actually granted (once-per-night)
    notice: reward
      // The morning after a blood moon pays no coins: its monsters carried them (game/dayNight.ts dawnReward).
      ? { key: reward.coins ? 'notice.dawnReward' : 'notice.blood.reward', vars: { xp: reward.xp, coins: reward.coins, item: { key: DAWN_LOOT_KEYS[reward.lootRarity] } } }
      : { key: 'notice.dawn' },
  };
}
