// spellCast.js — pure cast-resolution helpers (no React/store) so the load-bearing damage line is gate-able.
// The cast reads its base damage from the store's getSpellStats, the tier its caster's level has reached
// (game/spellTiers.js), not the static SPELL_TYPES base, so a level's tier reaches combat. A spell with no tier row
// (getSpellStats returns null) falls back to spell.damage; a spellType the game does not know never reaches here, since
// the caller looks the spell up by its own keys (game/spells.js spellTypeOf) and stops on null. Tier I equals the static
// base for all four spells.
import { spellHit } from './combat.ts';
import type { SpellId } from '../game/spells.ts';
import type { GameState } from '../store/gameState.ts';

type SpellStats = GameState['getSpellStats'] | null | undefined;

export function resolveCastBaseDamage(getSpellStats: SpellStats, spell: { readonly damage: number }, spellType: SpellId): number {
  const leveled = typeof getSpellStats === 'function' ? getSpellStats(spellType) : null;
  return leveled?.damage ?? spell.damage;
}

// The cast charges the manaCost of the same tier row, so a higher tier costs what its row says. `staticBase` is
// SPELL_MANA_COSTS[spellType] (the caller resolves it, so this stays store- and import-free) and covers a spell with no
// tier row. `||`, not `??`: a 0 manaCost falls through to the static base, and no tier row costs 0.
export function resolveCastManaCost(getSpellStats: SpellStats, spellType: SpellId, staticBase: number | undefined): number {
  const leveled = typeof getSpellStats === 'function' ? getSpellStats(spellType) : null;
  return (leveled && leveled.manaCost) || staticBase || 15;
}

/** What a cast of `spellType` hits for before a crit and what it costs, for the player in the store's `state`: the numbers
 *  a panel shows are the cast's own. */
export function castNumbers(state: Pick<GameState, 'getSpellStats' | 'getEffectiveAttributes'>, spellType: SpellId): { damage: number; mana: number } {
  const row = state.getSpellStats(spellType);
  return { damage: spellHit(state.getEffectiveAttributes(), row.damage), mana: row.manaCost };
}
