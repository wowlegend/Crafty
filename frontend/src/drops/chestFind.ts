// chestFind.ts: what kind of chest lies at a place, and what is in one. Six of eleven players who saw only the screen wrote the same of the old ones: a potion again. So
// what is in one can be told from afar, the better ones are few, and none holds a lone potion. Pure.
import type { ItemName } from '../data/items.ts';
import type { ChestKind } from '../render/chestShape.ts';
import { zoneTier } from '../world/zoneTier.ts';

export type { ChestKind };
/** The shares of iron and gold among those near home, and what each tier of distance (world/zoneTier.ts) adds. */
const GOLD = 0.05, IRON = 0.22, GOLD_TIER = 0.015, IRON_TIER = 0.04;

/** A lot drawn for a place, 0 to 1. */
function lot(x: number, z: number, seed: number) {
  let h = (seed ^ Math.imul(Math.round(x), 0x85ebca6b) ^ Math.imul(Math.round(z), 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** The chest at (x, z) in the land of `seed`: the same on every friend's page, which is told of its place alone. */
export function kindAt(x: number, z: number, seed: number): ChestKind {
  const roll = lot(x, z, seed), tier = zoneTier(x, z), gold = GOLD + GOLD_TIER * tier;
  return roll < gold ? 'gold' : roll < gold + IRON + IRON_TIER * tier ? 'iron' : 'oak';
}
/** What looks like a gold one, away from home, is about as often no chest at all: a Lockjaw sits there very still and waits (game/creatureRoster.ts), and in the far
 *  land now and then a Vaultmaw. It can be told by who stops to look: it snores, and its lid goes up and down with that. */
const BITES = 0.07, HOME_M = 70, VAULT = 0.4;
export function bitesAt(x: number, z: number, seed: number): 'lockjaw' | 'vaultmaw' | null {
  const roll = lot(z, x, seed ^ 0x5f3759df);
  if (Math.hypot(x, z) < HOME_M || roll >= BITES) return null;
  return zoneTier(x, z) >= 3 && roll < BITES * VAULT ? 'vaultmaw' : 'lockjaw';
}
/** A landmark's own chest, which is had once: iron, and gold far out. */
export const landmarkKind = (x: number, z: number): ChestKind => (zoneTier(x, z) >= 3 ? 'gold' : 'iron');

export interface Find { coins: number; items: ItemName[]; /** A relic they have not got, or one that grows. */ relic: boolean; /** A weapon crate. */ crate: boolean }
/** Supplies the bag is short of come first, so a chest is never what one has too many of. */
const FULL = 3;

/** What is in a chest of `kind` at `tier`, for a bag that holds `have(item)`. `roll`: 0 to 1, a new one each time it is asked. */
export function findIn(kind: ChestKind, tier: number, have: (item: ItemName) => number, roll: () => number): Find {
  const from = (least: number, more: number) => Math.round(least + more * roll());
  if (kind === 'gold') {
    const crate = roll() < 0.6;
    return { coins: from(45, 25) + 6 * tier, items: crate ? ['Diamond'] : ['Golden Crown', 'Diamond', 'Diamond'], relic: roll() < 0.4, crate };
  }
  if (kind === 'iron') {
    const r = roll(), items: ItemName[] = r < 0.42 ? ['Diamond'] : r < 0.62 ? ['Star Fragment'] : ['Emerald'];
    return { coins: from(9, 8) + 2 * tier, items, relic: r >= 0.62, crate: false };
  }
  const short = (['Health Potion', 'Mana Potion'] as const).filter((p) => have(p) < FULL), r = roll();
  const items: ItemName[] = short.length && r < 0.6 ? [short[Math.floor(roll() * short.length)]] : r < 0.8 ? ['Iron Nugget', 'Iron Nugget'] : ['Emerald'];
  return { coins: from(3, 4) + tier, items, relic: false, crate: false };
}
