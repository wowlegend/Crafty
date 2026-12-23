// spellCast.js: what the gear page says of a spell.
import { spellHit } from './combat.js';
import { spellStatsAt } from '../game/spellTiers.js';

/** What `spellType` hits for before a crit, for the player in the store's `state`. */
export function castNumbers(state, spellType) {
  return { damage: spellHit(state.getEffectiveAttributes(), spellStatsAt(spellType, state.level).damage) };
}
