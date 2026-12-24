// merchant.ts: what a creature's drop fetches in coins. Leather, String, Iron Nugget and Emerald are the Forge's too (game/forge.ts) and are worth more
// there; the rest only the merchant buys.

import type { ItemName } from '../data/items.ts';
import type { Counts } from '../store/gameState.ts';

/** Coins the merchant pays for one of each drop. */
export const LOOT_BUY_PRICE: Readonly<Partial<Record<ItemName, number>>> = {
  Bone: 1,
  Arrow: 1,
  String: 1,
  'Spider Eye': 2,
  Leather: 2,
  'Iron Nugget': 3,
  Emerald: 15,
  'Ender Pearl': 25,
  'Dragon Scale': 40,
};

/** The part of the store a sale reads and writes. */
interface Purse { coins: number; inventory: { blocks: Counts } }

const held = (state: Partial<Purse> | null | undefined, item: ItemName) => Math.max(0, Math.floor(Number(state?.inventory?.blocks?.[item])) || 0);

/** What the player can sell now: one `{ item, have, price }` per drop the merchant buys and the player holds. */
export function sellable(state: Partial<Purse> | null | undefined) {
  return (Object.entries(LOOT_BUY_PRICE) as [ItemName, number][])
    .map(([item, price]) => ({ item, have: held(state, item), price }))
    .filter((row) => row.have > 0);
}

/** Sells one `item`: the state after it, or the same state, not `ok`, when the merchant does not buy it or the player holds none. */
export function sellLoot<S extends Purse>(state: S, item: ItemName): { ok: boolean; state: S } {
  const price = Object.prototype.hasOwnProperty.call(LOOT_BUY_PRICE, item) ? LOOT_BUY_PRICE[item] : 0;
  const have = held(state, item);
  if (!price || have < 1) return { ok: false, state };
  const blocks = { ...state.inventory.blocks, [item]: have - 1 };
  const coins = Math.max(0, Math.floor(Number(state.coins)) || 0) + price;
  return { ok: true, state: { ...state, inventory: { ...state.inventory, blocks }, coins } };
}
