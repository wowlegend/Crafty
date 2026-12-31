// pour.ts: what was found (chestFind.ts) let go into the world: out of a chest as its lid goes up, or out of the mouth of a
// Lockjaw (swallowed.ts). The scene's (DropsView.tsx puts it in GameMethods), since the coins need the three that the title does without.
import type { ItemName } from '../data/items.ts';
import type { Triple } from '../types/place.ts';
import { CRATE } from '../game/crates.ts';
import type { Rng } from '../game/simRandom.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { zoneTier } from '../world/zoneTier.ts';
import { findIn, type ChestKind } from './chestFind.ts';
import { spillPurse } from './spill.ts';

/** The coins its purse is seen as; what every thing out of one pays as it is picked up (a token's own is paid once, when it is used: ui/menu/GearPage.tsx). */
const COINS = { oak: 5, iron: 9, gold: 16 } as const, PICKUP_XP = 10;

/** What a chest of `kind` holds, out of it at `at` `wait` seconds from now. `banked`: straight into the bag, but for the coins, which are seen. The things in it, a relic too. */
export function pour(kind: ChestKind, at: Triple, roll: Rng, wait: number, banked = false): ItemName[] {
  const s = useGameStore.getState(), find = findIn(kind, zoneTier(at[0], at[2]), (item) => s.inventory?.blocks?.[item] ?? 0, roll);
  const relic = find.relic ? GameMethods.nextRelic?.(roll()) : undefined, items: ItemName[] = [...find.items, ...(relic ? [relic] : [])];
  spillPurse(find.coins, COINS[kind], at, wait);
  if (find.crate) {
    // It climbs out once the lid is clear of it; a world without its night yet has it in the bag.
    if (GameMethods.dropCrate) GameMethods.dropCrate(at, wait * 2); else s.addToInventory(CRATE, 1);
  }
  if (banked) {
    for (const item of items) if (item !== relic || !GameMethods.takeRelic?.(item)) s.addToInventory(item, 1);
    s.grantXP(items.length * PICKUP_XP, 'Looted');
  } else for (const [i, item] of items.entries()) GameMethods.spawnLootDrop?.(item, PICKUP_XP, at, wait * (1.5 + 0.5 * i));
  emit(EVENTS.chestOpen, kind, { x: at[0], y: at[1], z: at[2] });
  return items;
}
