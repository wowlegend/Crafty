import { MOB_TYPES } from './mobTypes.ts';
import { ELITE_RANKS, type EliteRank } from './eliteRank.ts';

const UNLISTED_XP = 10;

// What the player's kill of a mob of this type is worth in XP. The XP drop, kill-quest credit and the kill count all read
// it, keyed by type, so they cannot disagree about one kill: a kill worth 0 (a Settler) pays nothing and counts toward
// nothing. An elite's `rank` (entity.elite) multiplies it (game/eliteRank.js).
export function killXP(mobType: string, rank: EliteRank | null = null): number {
  return (MOB_TYPES[mobType]?.xp ?? UNLISTED_XP) * (rank ? ELITE_RANKS[rank].xp : 1);
}
