// killCoins.js — what a kill is worth in coins. It follows the kill's XP, so a harder monster and an elite's rank pay more
// by the same rule, and a kill worth no XP (a Settler) pays none. Livestock pays none either: coins are for the fights.
import { killXP } from './killReward.js';
import { MOB_TYPES } from './mobTypes.js';

const XP_A_COIN = 9;

/** Coins for the player's kill of a `mobType` of rank `rank` (game/eliteRank.js), 0 for what pays none. */
export function killCoins(mobType, rank = null) {
  if (MOB_TYPES[mobType]?.passive) return 0;
  return Math.round(killXP(mobType, rank) / XP_A_COIN);
}
