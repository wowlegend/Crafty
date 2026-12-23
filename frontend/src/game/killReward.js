import { MOB_TYPES } from './mobTypes.js';
import { ELITE_RANKS } from './eliteRank.js';

const UNLISTED_XP = 10;

// What the player's kill of a mob of this type is worth in XP. The XP drop, kill-quest credit and the kill count all read
// it, keyed by type, so they cannot disagree about one kill: a kill worth 0 (a Settler) pays nothing and counts toward
// nothing. An elite's `rank` (entity.elite) multiplies it (game/eliteRank.js).
/** @param {string} mobType @param {string | null} [rank] */
export function killXP(mobType, rank = null) {
  const xp = MOB_TYPES[mobType]?.xp;
  return (typeof xp === 'number' ? xp : UNLISTED_XP) * (ELITE_RANKS[rank]?.xp ?? 1);
}
