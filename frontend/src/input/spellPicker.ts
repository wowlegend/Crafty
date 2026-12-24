// The glyph of the element in hand.
import { SPELL_TYPES, type SpellId } from '../game/spells.ts';

/** The two spells whose glyph and colour are not named by their id. */
const DRAWN_AS: Partial<Record<SpellId, 'fire' | 'ice'>> = { fireball: 'fire', iceball: 'ice' };

type SpellGlyph = 'fire' | 'ice' | Exclude<SpellId, 'fireball' | 'iceball'>;
/** The element a spell is drawn as: its glyph's name (ui/primitives/glyphs.js) and its colour token (`--ui-spell-<element>`). */
export const spellGlyph = (id: SpellId): SpellGlyph => DRAWN_AS[id] ?? (id in SPELL_TYPES ? id as SpellGlyph : 'arcane');
