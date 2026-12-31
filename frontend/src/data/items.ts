import { ALL_WEAPONS, type Rarity as CrateRarity, type Style, type Weapon } from '../game/weapons.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';
import type { BLOCK_TYPES } from '../world/Blocks.js';
import { BLOCK_ALIAS, BLOCK_NAME } from '../world/blockIds.ts';

// items.ts: every item by a stable id. One scale of rarity for everything a player owns, the crate's (game/weapons.ts): what drops in every fight is common or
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
  // Off the lords of the dark, a piece a night (game/sets.ts).
  cinderhorn_shield: { name: 'Cinderhorn Shield', icon: 'shield', rarity: 'legendary' },
  cinderhorn_boots: { name: 'Cinderhorn Boots', icon: 'boots', rarity: 'legendary' },
  cinderhorn_helm: { name: 'Cinderhorn Helm', icon: 'helmet', rarity: 'legendary' },
  cinderhorn_plate: { name: 'Cinderhorn Plate', icon: 'chestplate', rarity: 'legendary' },
  duskpelt_shield: { name: 'Duskpelt Shield', icon: 'shield', rarity: 'legendary' },
  duskpelt_boots: { name: 'Duskpelt Boots', icon: 'boots', rarity: 'legendary' },
  duskpelt_hood: { name: 'Duskpelt Hood', icon: 'helmet', rarity: 'legendary' },
  duskpelt_coat: { name: 'Duskpelt Coat', icon: 'chestplate', rarity: 'legendary' },
  palebone_shield: { name: 'Palebone Shield', icon: 'shield', rarity: 'legendary' },
  palebone_boots: { name: 'Palebone Boots', icon: 'boots', rarity: 'legendary' },
  palebone_helm: { name: 'Palebone Helm', icon: 'helmet', rarity: 'legendary' },
  palebone_cage: { name: 'Palebone Cage', icon: 'chestplate', rarity: 'legendary' },
  // Relics (game/relics.ts): one is worn, and changes a power.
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

const BY_NAME = new Map<unknown, Item>(Object.values(ITEMS).map((item) => [item.name, item]));
const HOLDABLE = new Set<unknown>([...BY_NAME.keys(), ...Object.values(BLOCK_NAME), ...Object.keys(BLOCK_ALIAS)]);
/** Whether `name` is something a bag or a chest can hold: an item by its display name, or a block by its own. */
export const isItemName = (name: unknown): name is BagKey => HOLDABLE.has(name);

// An early save has a picture before every item's name.
const LEADING_EMOJI = /^(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{2190}-\u{21FF}])\u{FE0F}?\s?/u;
/** A name as the game writes it today. */
export function normalizeItemName<T>(name: T): T | string {
  return typeof name === 'string' ? name.replace(LEADING_EMOJI, '') : name;
}

const itemOf = (name: string | null | undefined) => BY_NAME.get(name) ?? BY_NAME.get(normalizeItemName(name));
/** A block, or a name nobody knows, is common. */
export const getItemRarity = (name: string | null | undefined): Rarity => itemOf(name)?.rarity ?? 'common';
/** Null for a block, which is drawn as itself. */
export const getItemIcon = (name: string | null | undefined): IconName | null => itemOf(name)?.icon ?? null;

/** What a bag counts that is neither an item nor a block: spent (ui/TradingInterface.tsx), never held or worn. */
export const CURRENCY_KEYS: readonly string[] = ['coins'];
