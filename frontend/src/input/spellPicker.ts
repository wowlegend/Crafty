// The name and the glyph of the element in hand.
import { SPELL_TYPES, type SpellId } from '../game/spells.ts';

/**
 * The i18n suffix differs from the spell id for two of the four: the roster calls them `fireball` and
 * `iceball` while the string tables call them `spell.fire` and `spell.ice`. That mismatch predates this
 * module, so it is mapped here explicitly rather than papered over with a `.replace('ball','')` — a string
 * transform masquerading as a contract is exactly how a rename ships a blank button. Anything absent from
 * this map falls through to its own id, and `spellPicker.test.js` asserts every entry resolves to a real
 * key in BOTH locales, so a new spell fails the suite instead of rendering an empty label.
 */
const LABEL_SUFFIX: Partial<Record<SpellId, 'fire' | 'ice'>> = { fireball: 'fire', iceball: 'ice' };

/** i18n key for a spell's display name, e.g. `fireball` -> `spell.fire`. */
export function spellLabelKey(id: SpellId): string {
  return `spell.${LABEL_SUFFIX[id] ?? id}`;
}

type SpellGlyph = 'fire' | 'ice' | Exclude<SpellId, 'fireball' | 'iceball'>;
/** The element a spell is drawn as: its glyph's name (ui/primitives/glyphs.js) and its colour token (`--ui-spell-<element>`). */
export const spellGlyph = (id: SpellId): SpellGlyph => LABEL_SUFFIX[id] ?? (id in SPELL_TYPES ? id as SpellGlyph : 'arcane');
