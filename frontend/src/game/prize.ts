// prize.ts: what a thing just won is worth to whoever won it, and what a quest pays one who has better on already. Pure.
import { getItemRarity, type BagKey, type ItemName, type Rarity } from '../data/items.ts';
import type { GameState, Slot } from '../store/gameState.ts';
import { EQUIPMENT_STATS, getItemSlot, getWeaponBaseDamage } from './equipment.ts';
import { gearStatRows, type Stat, type Stats } from './gearCompare.ts';

const STATS: Readonly<Record<string, Stats | undefined>> = EQUIPMENT_STATS;
/** What a point of each is worth beside the others: a point of strength is one and a half of every blow. */
const WORTH: Readonly<Record<Stat, number>> = { strength: 1.5, agility: 1, intellect: 1, armor: 0.7 };
type Tempers = Record<string, number> | null;

/** PURE. One number for how good a thing is to wear: only ever set against another of its own slot. */
export function worthOf(item: string | null | undefined, tempers: Tempers = null): number {
  if (!item) return 0;
  const stats = STATS[item] ?? {}, sum = (Object.keys(WORTH) as Stat[]).reduce((n, k) => n + (stats[k] ?? 0) * WORTH[k], 0);
  return sum + (getItemSlot(item) === 'weapon' ? getWeaponBaseDamage(item, tempers) : 0);
}

/** How hard a weapon's plain blow is by itself. */
const blowOf = (item: string | null, tempers: Tempers) => Math.round(getWeaponBaseDamage(item, tempers) + (STATS[item ?? '']?.strength ?? 0) * 1.5);

export interface Prize {
  item: ItemName; slot: Slot; rarity: Rarity; worn: ItemName | null;
  /** Worth a card of its own: better than what is worn, a power, or a thing of legend. */
  shouts: boolean;
  /** What it changes, the good first: `blow` a weapon's own hit. Nothing for a relic, whose power is told in words. */
  gains: { key: Stat | 'blow'; diff: number }[];
}
const LOUD: ReadonlySet<Rarity> = new Set(['epic', 'legendary', 'mythic']);

/** PURE. What `item` is to somebody who wears `equipment`, or null for what is not worn at all. */
export function prizeOf(item: BagKey, equipment: Partial<GameState['equipment']>, tempers: Tempers = null): Prize | null {
  const slot = getItemSlot(item);
  if (!slot) return null;
  const worn = (equipment[slot] ?? null) as ItemName | null, rarity = getItemRarity(item), other = worn === item ? null : worn;
  const gains: Prize['gains'] = slot === 'relic' ? [] : gearStatRows(STATS[item], other ? STATS[other] : null).filter((r) => r.diff).map(({ key, diff }) => ({ key, diff }));
  if (slot === 'weapon') { const diff = blowOf(item, tempers) - blowOf(other, tempers); if (diff) gains.unshift({ key: 'blow', diff }); }
  gains.sort((a, b) => Math.sign(b.diff) - Math.sign(a.diff));
  return { item: item as ItemName, slot, rarity, worn, gains, shouts: slot === 'relic' || LOUD.has(rarity) || worthOf(item, tempers) > worthOf(worn, tempers) };
}

/** Each slot's own ladder, and the level a rung is paid from. */
const LADDER: Readonly<Partial<Record<Slot, readonly (readonly [ItemName, number])[]>>> = {
  weapon: [['Stone Sword', 1], ['Iron Sword', 1], ['Diamond Sword', 9]], offhand: [['Wooden Shield', 1], ['Iron Shield', 2], ['Diamond Shield', 8]],
  head: [['Leather Helmet', 1], ['Iron Helmet', 1], ['Diamond Helmet', 6]], chest: [['Leather Chestplate', 1], ['Iron Chestplate', 1], ['Diamond Chestplate', 7]],
  boots: [['Leather Boots', 1], ['Iron Boots', 1], ['Diamond Boots', 6]],
};
/** What a quest gives instead to one who has outgrown its piece of gear: stuff for the forge, more of it the further they are. */
const STUFF: ItemName = 'Star Fragment';

/** PURE. A quest's item as it is paid: the piece it promises, or the next one up its ladder that is better than what they wear or carry, or forge stuff. */
export function worthPaying(pay: { item: BagKey; count: number } | null, { equipment, inventory, level }: Pick<GameState, 'equipment' | 'inventory' | 'level'>): { item: BagKey; count: number } | null {
  const slot = pay && getItemSlot(pay.item), rungs = slot && LADDER[slot];
  if (!pay || !slot || !rungs) return pay;
  const have = [equipment[slot], ...rungs.map(([name]) => name).filter((name) => (inventory.blocks[name] ?? 0) > 0)].reduce((n, name) => Math.max(n, worthOf(name)), 0);
  const from = Math.max(0, rungs.findIndex(([name]) => name === pay.item));
  const next = rungs.slice(from).find(([name, at]) => level >= at && worthOf(name) > have);
  return next ? { item: next[0], count: 1 } : { item: STUFF, count: 1 + Math.min(3, Math.floor(level / 5)) };
}
