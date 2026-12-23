/**
 * spellTiers.ts: what each spell's row on the gear page says it hits for before the player's mind is counted, by the level that
 * raises it (ui/menu/GearPage.jsx).
 */
import type { SpellId } from './spells.ts';

export interface SpellTier { readonly minLevel: number; readonly damage: number }
export const SPELL_TIERS: Readonly<Record<SpellId, readonly SpellTier[]>> = {
  fireball: [{ minLevel: 1, damage: 50 }, { minLevel: 2, damage: 80 }, { minLevel: 5, damage: 120 }],
  iceball: [{ minLevel: 1, damage: 40 }, { minLevel: 2, damage: 65 }, { minLevel: 5, damage: 100 }],
  lightning: [{ minLevel: 1, damage: 75 }, { minLevel: 3, damage: 110 }, { minLevel: 5, damage: 160 }],
  arcane: [{ minLevel: 1, damage: 60 }, { minLevel: 3, damage: 90 }, { minLevel: 5, damage: 140 }],
};

/** The row `spellType` stands at for a player of `level`, or null for a name that is no spell. */
export function spellStatsAt(spellType: SpellId, level: number): SpellTier;
export function spellStatsAt(spellType: string, level: number): SpellTier | null;
export function spellStatsAt(spellType: string, level: number): SpellTier | null {
  if (!Object.prototype.hasOwnProperty.call(SPELL_TIERS, spellType)) return null;
  const tiers = SPELL_TIERS[spellType as SpellId];
  const lv = Number.isFinite(level) ? level : 1;
  let row = tiers[0];
  for (const t of tiers) if (lv >= t.minLevel) row = t;
  return row;
}
