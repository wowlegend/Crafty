// The name and the glyph of the element in hand.
import { SPELL_TYPES, type SpellId } from '../game/spells.ts';

/** Two of the four are named for the ball they throw, and drawn and said as the element. */
const LABEL_SUFFIX: Partial<Record<SpellId, 'fire' | 'ice'>> = { fireball: 'fire', iceball: 'ice' };

/** The line that names a spell. */
export function spellLabelKey(id: SpellId): string {
  return `spell.${LABEL_SUFFIX[id] ?? id}`;
}

type SpellGlyph = 'fire' | 'ice' | Exclude<SpellId, 'fireball' | 'iceball'>;
/** The element a spell is drawn as: its glyph's name (ui/primitives/glyphs.ts) and its colour token (`--ui-spell-<element>`). */
export const spellGlyph = (id: SpellId): SpellGlyph => LABEL_SUFFIX[id] ?? (id in SPELL_TYPES ? id as SpellGlyph : 'arcane');
