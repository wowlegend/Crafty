import { ALL_WEAPONS, type Rarity as CrateRarity, type Style, type Weapon } from '../game/weapons.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';
import type { BLOCK_TYPES } from '../world/Blocks.js';
import { BLOCK_ALIAS, BLOCK_NAME } from '../world/blockIds.ts';

// The item registry: name, icon and rarity by a stable id. `icon` is an `Icon` primitive's name (ui/primitives/Icon.jsx).
// One scale of rarity for everything a player owns, the crate's (game/weapons.ts): what drops in every fight is common or
// uncommon, so a purple or a gold light on the ground means something.

export type Rarity = CrateRarity | 'epic';
interface Item { readonly name: string; readonly icon: IconName; readonly rarity: Rarity }

const PLAIN = {
  bone:               { name: 'Bone',                icon: 'bone',       rarity: 'common' },
  leather:            { name: 'Leather',             icon: 'leather',    rarity: 'common' },
  iron_nugget:        { name: 'Iron Nugget',         icon: 'ore',        rarity: 'uncommon' },
  emerald:            { name: 'Emerald',             icon: 'emerald',    rarity: 'epic' },
  arrow:              { name: 'Arrow',               icon: 'arrow',      rarity: 'common' },
  spider_eye:         { name: 'Spider Eye',          icon: 'eye',        rarity: 'common' },
  string:             { name: 'String',              icon: 'string',     rarity: 'common' },
  ender_pearl:        { name: 'Ender Pearl',         icon: 'pearl',      rarity: 'epic' },
  health_potion:      { name: 'Health Potion',       icon: 'potion',     rarity: 'rare' },
  mana_potion:        { name: 'Mana Potion',         icon: 'potion',     rarity: 'rare' },
  diamond_gem:        { name: 'Diamond',             icon: 'diamond',    rarity: 'legendary' },
  golden_crown:       { name: 'Golden Crown',        icon: 'crown',      rarity: 'legendary' },
  star_fragment:      { name: 'Star Fragment',       icon: 'star',       rarity: 'legendary' },
  sword:              { name: 'sword',               icon: 'sword',      rarity: 'common' },
  wooden_shield:      { name: 'Wooden Shield',       icon: 'shield',     rarity: 'common' },
  stone_sword:        { name: 'Stone Sword',         icon: 'sword',      rarity: 'common' },
  leather_helmet:     { name: 'Leather Helmet',      icon: 'helmet',     rarity: 'common' },
  leather_chestplate: { name: 'Leather Chestplate',  icon: 'chestplate', rarity: 'common' },
  leather_boots:      { name: 'Leather Boots',       icon: 'boots',      rarity: 'common' },
  iron_sword:         { name: 'Iron Sword',          icon: 'sword',      rarity: 'uncommon' },
  iron_shield:        { name: 'Iron Shield',         icon: 'shield',     rarity: 'uncommon' },
  iron_helmet:        { name: 'Iron Helmet',         icon: 'helmet',     rarity: 'uncommon' },
  iron_chestplate:    { name: 'Iron Chestplate',     icon: 'chestplate', rarity: 'uncommon' },
  iron_boots:         { name: 'Iron Boots',          icon: 'boots',      rarity: 'uncommon' },
  diamond_sword:      { name: 'Diamond Sword',       icon: 'sword',      rarity: 'rare' },
  diamond_shield:     { name: 'Diamond Shield',      icon: 'shield',     rarity: 'epic' },
  diamond_helmet:     { name: 'Diamond Helmet',      icon: 'helmet',     rarity: 'epic' },
  diamond_chestplate: { name: 'Diamond Chestplate',  icon: 'chestplate', rarity: 'epic' },
  diamond_boots:      { name: 'Diamond Boots',       icon: 'boots',      rarity: 'epic' },
  crown_dragon_king:  { name: 'Crown of the Dragon King', icon: 'crown',  rarity: 'legendary' },
  // Relics (game/relics.js): one goes in the relic slot and changes an Aspect verb.
  relic_ember_fang:   { name: 'Ember Fang',          icon: 'fire',       rarity: 'epic' },
  relic_lodestone:    { name: 'Lodestone',           icon: 'force',      rarity: 'epic' },
  relic_snare_knot:   { name: 'Snare Knot',          icon: 'string',     rarity: 'epic' },
  relic_prism_shard:  { name: 'Prism Shard',         icon: 'rune',       rarity: 'epic' },
  relic_storm_anklet: { name: 'Storm Anklet', icon: 'lightning', rarity: 'epic' },
  relic_last_word: { name: 'Last Word', icon: 'fire', rarity: 'legendary' },
  relic_blood_cup: { name: 'Blood Cup', icon: 'health', rarity: 'epic' },
  relic_echo_bell: { name: 'Echo Bell', icon: 'sound', rarity: 'epic' },
  relic_winter_heart: { name: 'Winter Heart', icon: 'ice', rarity: 'epic' },
  relic_glass_fang: { name: 'Glass Fang', icon: 'woundatk', rarity: 'legendary' },
  relic_thorn_heart: { name: 'Thorn Heart', icon: 'shield', rarity: 'epic' },
  relic_ghost_blades: { name: 'Ghost Blades', icon: 'sword', rarity: 'legendary' },
  // What the lords of the dark leave (game/relics.ts LORD_GIFTS).
  relic_unburnt_coal: { name: 'Unburnt Coal', icon: 'fire', rarity: 'legendary' },
  relic_mirror_shard: { name: 'Mirror Shard', icon: 'diamond', rarity: 'legendary' },
  relic_stone_face: { name: 'Stone Face', icon: 'shield', rarity: 'legendary' },
  relic_hollow_seed: { name: 'Hollow Seed', icon: 'apple', rarity: 'legendary' },
  relic_dry_gullet: { name: 'Dry Gullet', icon: 'health', rarity: 'legendary' },
  relic_borrowed_lamps: { name: 'Borrowed Lamps', icon: 'star', rarity: 'legendary' },
  relic_burrow_claw: { name: 'Burrow Claw', icon: 'dagger', rarity: 'legendary' },
  relic_night_lamp: { name: 'Night Lamp', icon: 'eye', rarity: 'legendary' },
  relic_light_fingers: { name: 'Light Fingers', icon: 'arcane', rarity: 'legendary' },
  relic_second_skin: { name: 'Second Skin', icon: 'hide', rarity: 'legendary' },
  dragon_scale:       { name: 'Dragon Scale',             icon: 'shield', rarity: 'epic' },
  weapon_crate:       { name: 'Weapon Crate',        icon: 'chest-closed', rarity: 'legendary' },
} as const satisfies Record<string, Item>;
/** What an item is called: its key in the bag, in a hand, in a chest and in a save. */
export type ItemName = (typeof PLAIN)[keyof typeof PLAIN]['name'] | Weapon['name'];
/** A block as it is carried and chosen: its key in world/Blocks.js. */
export type BlockKey = keyof typeof BLOCK_TYPES;
/** What a bag may hold: an item, a block, or one of the tools a new player starts with. */
export type BagKey = ItemName | BlockKey | 'shovel' | 'axe';
/** What a bag or a chest holds more than none of. */
export const held = (bag: Partial<Record<BagKey, number>> | null | undefined) => (Object.entries(bag ?? {}) as [BagKey, number][]).filter(([, n]) => n > 0);

/** Every item by its id, the crate's weapons among them. */
export const ITEMS: Record<string, Item> = { ...PLAIN };
// The crate's weapons and their giants (game/weapons.ts), by the shape each kind has.
const WEAPON_ICON: Record<Style, IconName> = { sword: 'sword', knives: 'dagger', spear: 'arrow', axe: 'mace', great: 'sword', hammer: 'hammer' };
for (const w of ALL_WEAPONS) ITEMS[`${w.giant ? 'giant-' : ''}${w.slug}`] = { name: w.name, icon: WEAPON_ICON[w.style], rarity: w.rarity };

// Lookup maps built from ITEMS (clean display name -> id / rarity).
export const NAME_TO_ID: Record<string, string> = {};
export const NAME_TO_RARITY: Record<string, Rarity> = {};
for (const [id, def] of Object.entries(ITEMS)) {
  NAME_TO_ID[def.name] = id;
  NAME_TO_RARITY[def.name] = def.rarity;
}

const HOLDABLE = new Set<unknown>([...Object.keys(NAME_TO_ID), ...Object.values(BLOCK_NAME), ...Object.keys(BLOCK_ALIAS)]);
/** Whether `name` is something a bag or a chest can hold: an item by its display name, or a block by its own. */
export const isItemName = (name: unknown): name is BagKey => HOLDABLE.has(name);

// A single leading emoji (+ optional U+FE0F variation selector + optional space).
// Ranges (expressed via \u{...} so this file stays emoji-free):
//   \u{1F000}-\u{1FAFF}  pictographic supplementary plane
//   \u{2600}-\u{27BF}    misc symbols + dingbats
//   \u{2B00}-\u{2BFF}    misc symbols and arrows
//   \u{2300}-\u{23FF}    misc technical (incl. some emoji)
//   \u{2190}-\u{21FF}    arrows
const LEADING_EMOJI = /^(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{2190}-\u{21FF}])\u{FE0F}?\s?/u;

// Strip ONE leading emoji (+ optional U+FE0F + following space). Returns the
// input unchanged when there is no leading emoji.
export function normalizeItemName<T>(name: T): T | string {
  if (typeof name !== 'string') return name;
  return name.replace(LEADING_EMOJI, '');
}

// Rarity by stable id OR (clean / emoji-prefixed) display name. Falsy -> common.
// A block, or a name nobody knows, is common.
export function getItemRarity(idOrName: string | null | undefined): Rarity {
  if (!idOrName) return 'common';
  if (ITEMS[idOrName]) return ITEMS[idOrName].rarity;
  const clean = normalizeItemName(idOrName);
  if (ITEMS[clean]) return ITEMS[clean].rarity;
  if (NAME_TO_RARITY[clean]) return NAME_TO_RARITY[clean];
  return 'common';
}

// Icon primitive name by stable id OR display name. Unknown/blocks -> null
// (caller renders a BLOCK_TYPES color swatch, never an emoji).
export function getItemIcon(idOrName: string | null | undefined): IconName | null {
  if (!idOrName) return null;
  if (ITEMS[idOrName]) return ITEMS[idOrName].icon;
  const clean = normalizeItemName(idOrName);
  if (ITEMS[clean]) return ITEMS[clean].icon;
  const id = NAME_TO_ID[clean];
  if (id) return ITEMS[id].icon;
  return null;
}

/**
 * Inventory keys that are neither a registered ITEM nor a placeable BLOCK, and are still real.
 *
 * The inventory is a bare string->count map: `addToInventory` writes ANY key blindly. That is how Bow ->
 * Arrow x5, Torch -> torch x4 and Planks -> planks x4 shipped and survived (removed 2026-08-09) -- three
 * recipe outputs whose keys resolved on no path in the entire frontend, so the item appeared in the bag
 * and then did nothing, while the ingredients had already been debited.
 *
 * These are the genuine exceptions: CURRENCIES with real consumers, not placeable and not equippable. Each
 * entry names its consumer, because an unjustified entry here turns a gate that catches that class into an
 * allowlist that hides it.
 *
 *   coins    — the shop currency (ui/TradingInterface.jsx)
 */
export const CURRENCY_KEYS: readonly string[] = ['coins'];

/**
 * Can the game actually DELIVER this inventory key -- is there any path on which it means something?
 * A key that answers false here is one the player receives and can never use.
 */
/** @internal The oracle the Forge output gate checks every deliverable against. */
export function isDeliverableKey(key: unknown): boolean {
  if (!key || typeof key !== 'string') return false;
  return !!(ITEMS[key] || NAME_TO_ID[key] || CURRENCY_KEYS.includes(key));
}
