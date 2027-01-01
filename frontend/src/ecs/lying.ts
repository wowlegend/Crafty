// lying.ts: what lies about and is the player's all the same: whatever they leave behind is put in their bag in the end (systems/LootSystem.tsx),
// so a page that goes before that is no reason to lose it. A save counts it in (game/saveSchema.ts). Its length is the pools' own bound.
import type { ItemName } from '../data/items.ts';
import type { Sure } from '../game/crates.ts';
import { lootDropsQuery, xpOrbsQuery } from './world.ts';

/** `sure`: what those of the crates that are no plain ones are sure to hold. One that was struck is open already, and its weapon in the bag. */
export interface Lying { items: readonly ItemName[]; coins: number; xp: number; sure: readonly Sure[] }

export function lyingAbout(): Lying {
  const items: ItemName[] = [], sure: Sure[] = [];
  let coins = 0, xp = 0;
  for (const drop of lootDropsQuery.entities) {
    if (!drop.crate) { items.push(drop.item); xp += drop.xp || 0; } // a lord's crate is counted by itself (store cratesOut)
    else if (!drop.strike && (drop.least || drop.plus)) sure.push({ least: drop.least, plus: drop.plus || undefined });
  }
  for (const { coin, amount } of xpOrbsQuery.entities) if (coin) coins += amount; else xp += amount;
  return { items, coins, xp, sure };
}
