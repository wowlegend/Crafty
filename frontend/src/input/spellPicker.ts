// The name and the glyph of the element in hand.
import type { SpellId } from '../game/spells.ts';

type SpellGlyph = 'fire' | 'ice' | 'lightning' | 'arcane';
const GLYPHS: Readonly<Record<SpellId, SpellGlyph>> = { fireball: 'fire', iceball: 'ice', lightning: 'lightning', arcane: 'arcane' };

/** The element a spell is drawn as: its glyph's name (ui/primitives/glyphs.ts) and its colour token (`--ui-spell-<element>`). An old save may hold a spell
 *  that is no more. */
export const spellGlyph = (id: SpellId): SpellGlyph => GLYPHS[id] ?? 'arcane';

/** i18n key for a spell's display name, e.g. `fireball` -> `spell.fire`. */
export const spellLabelKey = (id: SpellId): string => `spell.${spellGlyph(id)}`;
