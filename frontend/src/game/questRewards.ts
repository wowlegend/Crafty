// questRewards.ts: what a quest pays: its XP, coins by it, and an item where it has one.
import type { BagKey } from '../data/items.ts';

const QUEST_COIN_RATE = 0.4;

/** What a quest says it pays, as its row or a save has it. */
interface Paying { readonly xpReward?: number; readonly itemReward?: { readonly item: BagKey; readonly count?: number } | null }

export function questRewards({ xpReward, itemReward }: Paying): { xp: number; coins: number; item: { item: BagKey; count: number } | null } {
  const xp = Math.max(0, Math.round(Number(xpReward) || 0));
  return {
    xp, coins: Math.round(xp * QUEST_COIN_RATE),
    item: itemReward?.item ? { item: itemReward.item, count: Math.max(1, Math.round(Number(itemReward.count) || 1)) } : null,
  };
}
