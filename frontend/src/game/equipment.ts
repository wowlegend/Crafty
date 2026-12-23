/**
 * equipment.ts — pure, single source of truth for item->slot + weapon->base-damage
 * metadata (consumed by the combat loop AND the build UI). React/store-free.
 */
import { ALL_RELICS, type RelicName } from './relics.ts';
import type { ItemName } from '../data/items.ts';
import type { Slot } from '../store/gameState.ts';
import { ALL_WEAPONS, weaponBase } from './weapons.ts';

const SLOT_ITEMS: Record<Slot, readonly ItemName[]> = {
  weapon: ['sword', 'Stone Sword', 'Iron Sword', 'Diamond Sword', ...ALL_WEAPONS.map((w) => w.name)],
  offhand: ['Wooden Shield', 'Iron Shield', 'Diamond Shield'],
  head: ['Golden Crown', 'Leather Helmet', 'Iron Helmet', 'Diamond Helmet', 'Crown of the Dragon King'],
  chest: ['Leather Chestplate', 'Iron Chestplate', 'Diamond Chestplate'],
  boots: ['Leather Boots', 'Iron Boots', 'Diamond Boots'],
  relic: Object.keys(ALL_RELICS) as RelicName[], // the one relic slot: each relic changes how you fight (game/relics.js), no stat
};

/** The slot `itemName` is worn in, or null for what is not worn. */
export function getItemSlot(itemName: string | null | undefined): Slot | null {
  if (!itemName) return null;
  for (const slot of Object.keys(SLOT_ITEMS) as Slot[]) if ((SLOT_ITEMS[slot] as readonly string[]).includes(itemName)) return slot;
  return null;
}

const WEAPON_BASE_DAMAGE: Record<string, number> = { 'Stone Sword': 12, 'Iron Sword': 20, 'Diamond Sword': 35, sword: 10 } satisfies Partial<Record<ItemName, number>>;

/** Flat base melee damage for the equipped weapon name (default 5 = unarmed/unknown). `tempers` holds how far each giant
 *  has been tempered (store weaponTemper). */
export function getWeaponBaseDamage(weaponName: string | null | undefined, tempers: Record<string, number> | null = null): number {
  if (!weaponName) return 5;
  return WEAPON_BASE_DAMAGE[weaponName] || weaponBase(weaponName, tempers?.[weaponName]) || 5;
}
