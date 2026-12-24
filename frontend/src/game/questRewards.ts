// questRewards.ts — B4 quest rewards (pure math, node-testable).
//
// Quests used to grant XP ONLY. Now each quest also pays COINS and may grant an ITEM, so completing
// a quest has a real payoff (gear / mats / recipe) — the way you earn back the gear B6 stripped from
// the starter kit. Data-driven: a quest carries `xpReward` (existing) + optional `coinReward` and
// `itemReward: {item, count}`; coins default to a conservative fraction of xp when not specified.
// Clamped + NaN-safe so a malformed quest entry can never grant a negative/NaN reward. Consumed by
// claimQuest (quests/useQuestSystem.ts). Locked by questRewards.test.js + quest-rewards-gates.

import type { BagKey } from '../data/items.ts';

/** Default coin payout as a fraction of a quest's xp reward (when no explicit coinReward). */
export const QUEST_COIN_RATE = 0.4;

/** What a quest says it pays, as its row or a save has it. */
export interface Paying { readonly xpReward?: number; readonly coinReward?: number; readonly itemReward?: { readonly item: BagKey; readonly count?: number } | null }
export interface Reward { xp: number; coins: number; item: { item: BagKey; count: number } | null }
/** Normalize a quest's full reward bundle. */
export function questRewards(quest: Paying | null | undefined): Reward {
  const q: Paying = quest || {};
  const xp = Math.max(0, Math.round(Number(q.xpReward) || 0));
  const coins = q.coinReward != null
    ? Math.max(0, Math.round(Number(q.coinReward) || 0))
    : Math.round(xp * QUEST_COIN_RATE);
  const ir = q.itemReward;
  const item = ir && ir.item
    ? { item: ir.item, count: Math.max(1, Math.round(Number(ir.count) || 1)) }
    : null;
  return { xp, coins, item };
}
