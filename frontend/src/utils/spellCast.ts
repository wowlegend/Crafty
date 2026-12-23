// spellCast.ts: what the gear page says of a spell.
import { spellHit } from './combat.ts';
import { spellStatsAt } from '../game/spellTiers.ts';
import type { SpellId } from '../game/spells.ts';
import type { GameState } from '../store/gameState.ts';

/** What `spellType` hits for before a crit, for the player in the store's `state`. */
export function castNumbers(state: Pick<GameState, 'getEffectiveAttributes' | 'level'>, spellType: SpellId): { damage: number } {
  return { damage: spellHit(state.getEffectiveAttributes(), spellStatsAt(spellType, state.level).damage) };
}
