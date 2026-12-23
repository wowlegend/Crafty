// killCoins.js — what a kill is worth in coins. It follows the kill's XP, so a harder monster and an elite's rank pay more
// by the same rule, and a kill worth no XP (a Settler) pays none. Livestock pays none either: coins are for the fights.
import { killXP } from './killReward.ts';
import { MOB_TYPES } from './mobTypes.ts';
import type { EliteRank } from './eliteRank.ts';

const XP_A_COIN = 9;

/** Coins for the player's kill of a `mobType` of rank `rank` (game/eliteRank.js), 0 for what pays none. */
export function killCoins(mobType: string, rank: EliteRank | null = null): number {
  if (MOB_TYPES[mobType]?.passive) return 0;
  return Math.round(killXP(mobType, rank) / XP_A_COIN);
}
