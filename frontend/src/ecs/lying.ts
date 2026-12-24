// lying.ts: what lies about and is the player's all the same: whatever they leave behind is put in their bag in the end (systems/LootSystem.tsx),
// so a page that goes before that is no reason to lose it. A save counts it in (game/saveSchema.ts). Its length is the pools' own bound.
import type { ItemName } from '../data/items.ts';
import { lootDropsQuery, xpOrbsQuery } from './world.ts';

export interface Lying { items: readonly ItemName[]; coins: number; xp: number }

export function lyingAbout(): Lying {
  const items: ItemName[] = [];
  let coins = 0, xp = 0;
  for (const drop of lootDropsQuery.entities) if (!drop.crate) { items.push(drop.item); xp += drop.xp || 0; } // a lord's crate is counted by itself (store cratesOut)
  for (const { coin, amount } of xpOrbsQuery.entities) if (coin) coins += amount; else xp += amount;
  return { items, coins, xp };
}
