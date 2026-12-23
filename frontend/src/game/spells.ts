/**
 * spells.ts: the four spells by the names a save and a friend's page know them by, and how a friend's flies here
 * (net/ui/FriendSpells.tsx). What a spell does is powers/spells.ts. Hues come from theme/tokens MAGIC, the one element colour.
 */
import { MAGIC } from '../theme/tokens.js';

export interface Spell {
  trailColor: string;
  /** Metres a second. */
  speed: number;
  size: number;
}
export type SpellId = keyof typeof SPELL_TYPES;

export const SPELL_TYPES = {
  fireball: { trailColor: MAGIC.fire, speed: 25, size: 1.2 },
  iceball: { trailColor: MAGIC.ice, speed: 20, size: 1.0 },
  lightning: { trailColor: MAGIC.lightning, speed: 60, size: 0.8 },
  arcane: { trailColor: MAGIC.arcane, speed: 30, size: 1.1 },
} satisfies Record<string, Spell>;

/** The spell named `id`, or null: a saved spell name is untrusted, and `constructor` or `toString` is no spell. */
export function spellTypeOf(id: string): Spell | null {
  return Object.prototype.hasOwnProperty.call(SPELL_TYPES, id) ? SPELL_TYPES[id as SpellId] : null;
}
