import { MOB_TYPES } from './mobTypes.ts';
import { ELITE_RANKS, type EliteRank } from './eliteRank.ts';

const UNLISTED_XP = 10;

/** What the player's kill of a mob is worth in XP. The drop, the quests and the kill count all go by it: one worth 0, a Settler, counts for nothing. */
export function killXP(mobType: string, rank: EliteRank | null = null): number {
  return (MOB_TYPES[mobType]?.xp ?? UNLISTED_XP) * (rank ? ELITE_RANKS[rank].xp : 1);
}
