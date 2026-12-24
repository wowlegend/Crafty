// lootTier.ts: the further from the start, the likelier the rarer drops. Common ones keep their rates.
/** Each tier adds this share to a row's chance, up to the cap. */
const RARITY_BONUS_PER_TIER = 0.25;
export const RARITY_BONUS_CAP = 1;
export function tierRarityBonus(zoneTier: number) {
  return Math.min(zoneTier * RARITY_BONUS_PER_TIER, RARITY_BONUS_CAP);
}

/** The chance, 0 to 1, of a row of `rarity` at a distance's tier (world/zoneTier.ts). */
export function tierLootChance(baseChance: number, rarity: string | null | undefined, zoneTier: number): number {
  if (rarity == null || rarity === 'common') return baseChance;
  return Math.min(1, baseChance * (1 + tierRarityBonus(zoneTier)));
}
