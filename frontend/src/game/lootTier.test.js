import { describe, it, expect } from 'vitest';
import { RARITY_BONUS_CAP, tierLootChance, tierRarityBonus } from './lootTier.js';

describe('the further out, the likelier the rarer drops', () => {
  it('nothing more at the start, more with every tier, and no further than the cap', () => {
    const bonus = [0, 1, 2, 3, 4, 5].map(tierRarityBonus);
    expect(bonus[0]).toBe(0);
    for (let i = 1; i < 4; i++) expect(bonus[i]).toBeGreaterThan(bonus[i - 1]);
    expect(bonus.slice(4)).toEqual([RARITY_BONUS_CAP, RARITY_BONUS_CAP]);
  });

  it('a common drop keeps its rate, a rare one gains, and no chance passes certainty', () => {
    for (const rarity of ['common', null]) expect(tierLootChance(0.4, rarity, 4)).toBe(0.4);
    expect(tierLootChance(0.2, 'rare', 0)).toBeCloseTo(0.2, 10);
    expect(tierLootChance(0.2, 'rare', 2)).toBeCloseTo(0.2 * (1 + tierRarityBonus(2)), 10);
    expect(tierLootChance(0.8, 'epic', 4)).toBe(1);
  });
});
