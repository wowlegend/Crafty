/**
 * equipment.js — pure, single source of truth for item->slot + weapon->base-damage
 * metadata (consumed by the combat loop AND the build UI). React/store-free.
 */
import { RELICS } from './relics.js';
import { ALL_WEAPONS, weaponBase } from './weapons.js';

const SLOT_ITEMS = {
  weapon: ['sword', 'Stone Sword', 'Iron Sword', 'Diamond Sword', ...ALL_WEAPONS.map((w) => w.name)],
  offhand: ['Wooden Shield', 'Iron Shield', 'Diamond Shield'],
  head: ['Golden Crown', 'Leather Helmet', 'Iron Helmet', 'Diamond Helmet', 'Crown of the Dragon King'],
  chest: ['Leather Chestplate', 'Iron Chestplate', 'Diamond Chestplate'],
  boots: ['Leather Boots', 'Iron Boots', 'Diamond Boots'],
  relic: Object.keys(RELICS), // the one relic slot: each relic changes a verb (game/relics.js), no stat
};

/** itemName -> equip slot ('weapon'|'offhand'|'head'|'chest'|'boots') or null. */
export function getItemSlot(itemName) {
  if (!itemName) return null;
  for (const slot in SLOT_ITEMS) if (SLOT_ITEMS[slot].includes(itemName)) return slot;
  return null;
}

const WEAPON_BASE_DAMAGE = { 'Stone Sword': 12, 'Iron Sword': 20, 'Diamond Sword': 35, sword: 10 };

/** Flat base melee damage for the equipped weapon name (default 5 = unarmed/unknown). `tempers` holds how far each giant
 *  has been tempered (store weaponTemper). */
export function getWeaponBaseDamage(weaponName, tempers = null) {
  return WEAPON_BASE_DAMAGE[weaponName] || weaponBase(weaponName, tempers?.[weaponName]) || 5;
}
