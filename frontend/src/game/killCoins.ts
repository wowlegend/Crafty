// killCoins.js — what a kill is worth in coins. It follows the kill's XP, so a harder monster and an elite's rank pay more
// by the same rule (a rank may name its own share, `coins`), and a kill worth no XP (a Settler) pays none. Livestock pays
// none either: coins are for the fights.
import { killXP } from './killReward.ts';
import { ELITE_RANKS, type EliteRank } from './eliteRank.ts';
import { MOB_TYPES } from './mobTypes.ts';

const XP_A_COIN = 9;

/** Coins for the player's kill of a `mobType` of rank `rank` (game/eliteRank.ts), 0 for what pays none. */
export function killCoins(mobType: string, rank: EliteRank | null = null): number {
  if (MOB_TYPES[mobType]?.passive) return 0;
  const share = rank ? ELITE_RANKS[rank].coins : undefined;
  return Math.round((share ? killXP(mobType) * share : killXP(mobType, rank)) / XP_A_COIN);
}
