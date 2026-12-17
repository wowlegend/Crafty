import { describe, it, expect } from 'vitest';
import { LOOT_BUY_PRICE, sellable, sellLoot } from './merchant.js';

const state = (blocks, coins = 0) => ({ inventory: { blocks, tools: {}, magic: {} }, coins });

describe('the merchant buys loot', () => {
  it('a sale takes one of the drop and pays its price', () => {
    const s = state({ Emerald: 2, stone: 5 }, 3);
    const r = sellLoot(s, 'Emerald');
    expect(r.ok).toBe(true);
    expect(r.state.inventory.blocks.Emerald).toBe(1);
    expect(r.state.coins).toBe(3 + LOOT_BUY_PRICE.Emerald);
    expect(r.state.inventory.blocks.stone, 'a sale touched another stack').toBe(5);
  });

  it('a drop the player holds none of, or one the merchant does not buy, is refused and nothing changes', () => {
    const s = state({ stone: 5, Bone: 0 }, 3);
    for (const item of ['Bone', 'stone', 'Diamond Sword', '']) {
      const r = sellLoot(s, item);
      expect(r.ok, `${item} was sold`).toBe(false);
      expect(r.state).toBe(s);
    }
  });

  it('lists what the player holds that the merchant buys, at its price', () => {
    expect(sellable(state({ Bone: 3, stone: 9, Emerald: 0 }))).toEqual([{ item: 'Bone', have: 3, price: LOOT_BUY_PRICE.Bone }]);
  });
});
