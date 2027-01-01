// equipment.ts: where each thing is worn, what it adds, and how hard each blade hits.
import { ALL_RELICS, type RelicName } from './relics.ts';
import type { ItemName } from '../data/items.ts';
import type { Slot } from '../store/gameState.ts';
import type { Stats } from './gearCompare.ts';
import { computeEffective, deriveMaxStats, levelAttributes } from './progression.ts';
import { STARTING_BLADE } from './startingBag.ts';
import { ALL_WEAPONS, tempered, weaponBase } from './weapons.ts';

const SLOT_ITEMS: Record<Slot, readonly ItemName[]> = {
  weapon: ['sword', 'Stone Sword', 'Iron Sword', 'Diamond Sword', ...ALL_WEAPONS.map((w) => w.name)],
  offhand: ['Wooden Shield', 'Iron Shield', 'Diamond Shield', 'Cinderhorn Shield', 'Duskpelt Shield', 'Palebone Shield'],
  head: ['Golden Crown', 'Leather Helmet', 'Iron Helmet', 'Diamond Helmet', 'Crown of the Dragon King', 'Cinderhorn Helm', 'Duskpelt Hood', 'Palebone Helm'],
  chest: ['Leather Chestplate', 'Iron Chestplate', 'Diamond Chestplate', 'Cinderhorn Plate', 'Duskpelt Coat', 'Palebone Cage'],
  boots: ['Leather Boots', 'Iron Boots', 'Diamond Boots', 'Cinderhorn Boots', 'Duskpelt Boots', 'Palebone Boots'],
  relic: Object.keys(ALL_RELICS) as RelicName[], // the one relic slot: each relic changes how you fight (game/relics.js), no stat
};

/** The slot `itemName` is worn in, or null for what is not worn. */
export function getItemSlot(itemName: string | null | undefined): Slot | null {
  if (!itemName) return null;
  for (const slot of Object.keys(SLOT_ITEMS) as Slot[]) if ((SLOT_ITEMS[slot] as readonly string[]).includes(itemName)) return slot;
  return null;
}

const WEAPON_BASE_DAMAGE: Record<string, number> = { 'Stone Sword': 12, 'Iron Sword': 20, 'Diamond Sword': 35, sword: 10 } satisfies Partial<Record<ItemName, number>>;

/** Flat base melee damage for the equipped weapon name (default 5 = unarmed/unknown). `tempers` holds how much stronger
 *  each has been made (store weaponTemper, game/plus.ts). */
export function getWeaponBaseDamage(weaponName: string | null | undefined, tempers: Record<string, number> | null = null): number {
  if (!weaponName) return 5;
  const plus = tempers?.[weaponName];
  return Object.hasOwn(WEAPON_BASE_DAMAGE, weaponName) ? tempered(WEAPON_BASE_DAMAGE[weaponName]!, plus) : weaponBase(weaponName, plus) || 5;
}

/** What each thing worn adds. */
export const EQUIPMENT_STATS: Readonly<Partial<Record<ItemName, Stats>>> = {
  // Weapons
  'sword': { strength: 2, agility: 1 },
  'Stone Sword': { strength: 4, agility: 2 },
  'Iron Sword': { strength: 8, agility: 4 },
  'Diamond Sword': { strength: 15, agility: 8 },
  ...Object.fromEntries(ALL_WEAPONS.map((w) => [w.name, w.stats])),
  // Shields / Off-hands
  'Wooden Shield': { armor: 5, strength: 1 },
  'Iron Shield': { armor: 15, strength: 3 },
  'Diamond Shield': { armor: 30, strength: 6 },
  // Helmets
  'Golden Crown': { intellect: 10, armor: 5 },
  // The first dragon kill's trophy: the best helmet, and the one piece no Forge makes.
  'Crown of the Dragon King': { armor: 18, strength: 5, intellect: 8 },
  'Leather Helmet': { armor: 2, agility: 2 },
  'Iron Helmet': { armor: 6, strength: 2 },
  'Diamond Helmet': { armor: 15, strength: 4, intellect: 2 },
  // Chests
  'Leather Chestplate': { armor: 5, agility: 4 },
  'Iron Chestplate': { armor: 15, strength: 5 },
  'Diamond Chestplate': { armor: 35, strength: 10, intellect: 5 },
  // Boots
  'Leather Boots': { armor: 2, agility: 5 },
  'Iron Boots': { armor: 5, agility: 2 },
  'Diamond Boots': { armor: 12, agility: 6, strength: 3 },
  // Off the lords (game/sets.ts): less plate than diamond, more of the one thing each kind lived by, and powers.
  'Cinderhorn Shield': { armor: 24, strength: 9 }, 'Cinderhorn Boots': { armor: 9, strength: 6, agility: 2 }, 'Cinderhorn Helm': { armor: 12, strength: 7 }, 'Cinderhorn Plate': { armor: 28, strength: 14 },
  'Duskpelt Shield': { armor: 21, agility: 9 }, 'Duskpelt Boots': { armor: 8, agility: 12 }, 'Duskpelt Hood': { armor: 10, agility: 8, strength: 2 }, 'Duskpelt Coat': { armor: 23, agility: 15, strength: 4 },
  'Palebone Shield': { armor: 23, intellect: 10 }, 'Palebone Boots': { armor: 9, intellect: 8, agility: 2 }, 'Palebone Helm': { armor: 11, intellect: 10 }, 'Palebone Cage': { armor: 26, intellect: 16, strength: 2 }
};

/** How good a piece of gear is, for setting it beside another of its slot: a weapon's own blow, or all an armour piece adds; 0 for none. */
export function gearWorth(item: ItemName | null | undefined, tempers: Record<string, number> | null = null): number {
  const stats = item && EQUIPMENT_STATS[item];
  if (!stats) return 0;
  return getItemSlot(item) === 'weapon' ? getWeaponBaseDamage(item, tempers) + (stats.strength ?? 0) * 1.5 : Object.values(stats).reduce((sum, n) => sum + n, 0);
}

/** What a player of `level` is worth with `equipment` on: the level's own stats and the gear's. Every blow and every cap is worked out from it. */
export const statsWith = (level: number, equipment: Partial<Record<Slot, ItemName | null>>) => computeEffective(levelAttributes(level), equipment, EQUIPMENT_STATS);
/** A new player's caps: level 1's with what they start in. */
export const FRESH_CAPS = deriveMaxStats(1, statsWith(1, { weapon: STARTING_BLADE }));
