// progression.ts: the XP curve, the player's stats at a level, gear's bonuses on top, and the health and mana caps. All worked out from the level and the
// gear when asked, never stored, so a load cannot count one twice.
import type { Slot } from '../store/gameState.ts';
import type { Stat, Stats } from './gearCompare.ts';

export type Attributes = Record<Stat, number>;

/** From this level on each one costs the same: about two nights at the Hearth, or one in the deep of the dark, for a rune (powers/book.ts atLevel). */
const EVEN_FROM = 10;
/** XP required to advance FROM `level` to the next: half as much again each, until they cost the same. */
export function xpForLevel(level: number): number {
  const lv = Math.min(EVEN_FROM, Math.max(1, level || 1));
  return Math.floor(100 * Math.pow(1.5, lv - 1));
}

/** The way into `level` of a save from when each level above EVEN_FROM cost more than the last: the same share of the way, at what it costs now. */
export const evened = (level: number, xp: number): number => (level > EVEN_FROM ? Math.min(xpForLevel(level) - 1, Math.floor((xp / (100 * 1.5 ** (level - 1))) * xpForLevel(level))) : xp);

/** The player's own strength, agility and intellect at level 1 (armour comes from gear alone). */
const BASE_ATTRIBUTES: Readonly<Attributes> = { strength: 10, agility: 10, intellect: 10, armor: 0 };

/** What each level above the first adds to the player's own stats. */
const LEVEL_GROWTH = { strength: 2, agility: 1, intellect: 2 } as const satisfies Stats;

/** The player's own attributes at `level` (before gear). A non-finite or sub-1 level reads as level 1. */
export function levelAttributes(level: number): Attributes {
  const lv = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  return {
    strength: BASE_ATTRIBUTES.strength + LEVEL_GROWTH.strength * (lv - 1),
    agility: BASE_ATTRIBUTES.agility + LEVEL_GROWTH.agility * (lv - 1),
    intellect: BASE_ATTRIBUTES.intellect + LEVEL_GROWTH.intellect * (lv - 1),
    armor: BASE_ATTRIBUTES.armor,
  };
}

/** The own stats and what the worn items add to them. */
export function computeEffective(baseAttrs: Readonly<Attributes>, equipment: Partial<Record<Slot, string | null>> | null | undefined, statsTable: Readonly<Record<string, Stats>>): Attributes {
  const eff = { ...baseAttrs };
  for (const itemName of Object.values(equipment || {})) {
    const bonuses = itemName && statsTable ? statsTable[itemName] : null;
    if (!bonuses) continue;
    if (bonuses.strength) eff.strength = (eff.strength || 0) + bonuses.strength;
    if (bonuses.agility) eff.agility = (eff.agility || 0) + bonuses.agility;
    if (bonuses.intellect) eff.intellect = (eff.intellect || 0) + bonuses.intellect;
    if (bonuses.armor) eff.armor = (eff.armor || 0) + bonuses.armor;
  }
  return eff;
}

/** Derived resource caps from level + EFFECTIVE attributes. */
export function deriveMaxStats(level: number, effectiveAttrs: Stats | null | undefined) {
  const lv = Math.max(1, level || 1);
  const str = (effectiveAttrs && effectiveAttrs.strength) || 0;
  const int = (effectiveAttrs && effectiveAttrs.intellect) || 0;
  return {
    maxHealth: 100 + (lv - 1) * 10 + str * 5,
    maxMana: 100 + (lv - 1) * 5 + int * 2,
  };
}
