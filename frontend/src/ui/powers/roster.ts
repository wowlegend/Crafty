// What the powers page shows, as data: seven places for a rune, five families, the Hearts and the four elements. The page is
// handed a PowersView and says back what was pressed; it works out no rule of its own.
import { RUNE_GLYPHS } from '../../powers/runeGlyphs.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { FAMILY_TONE } from '../../powers/tones.ts';
import { isBond, type Bond } from '../../powers/bonds.ts';
import type { Line } from '../../i18n/i18n.ts';

export const PLACES = ['blow', 'heavy', 'spell', 'great', 'dodge', 'guard', 'kill'] as const;
export type Place = typeof PLACES[number];
export const FAMILIES = ['steel', 'weave', 'pull', 'wild', 'many'] as const;
export type Family = typeof FAMILIES[number];
export type RuneId = `${Family}-${Place}`;
export const HEARTS = ['beast', 'blade', 'prism', 'void', 'pack', 'dragon', 'giant'] as const;
export type HeartId = typeof HEARTS[number];
export const ELEMENTS = ['fire', 'frost', 'storm', 'void'] as const;
export type ElementId = typeof ELEMENTS[number];

/** The Heart three runes of a family wake. The dragon's and the giant's are won from them. */
export const HEART_OF: Record<Family, HeartId> = { steel: 'blade', weave: 'prism', pull: 'void', wild: 'beast', many: 'pack' };
export const TO_WAKE = 3;
export const TIERS = 3;

export const ELEMENT_LOOK: Record<ElementId, { icon: IconName; tone: string }> = {
  fire: { icon: 'fire', tone: '#FF7A3C' }, frost: { icon: 'ice', tone: '#6FC8FF' }, storm: { icon: 'lightning', tone: '#7FA2FF' }, void: { icon: 'void', tone: '#B98BFF' },
};
/** What each quick spell costs (powers/spells.ts COST). */
export const SPELL_COST: Record<ElementId, number> = { fire: 10, frost: 8, storm: 12, void: 14 };
export { FAMILY_TONE };
export const HEART_TONE: Record<HeartId, string> = {
  beast: FAMILY_TONE.wild, blade: FAMILY_TONE.steel, prism: FAMILY_TONE.weave, void: FAMILY_TONE.pull, pack: FAMILY_TONE.many, dragon: '#C89BFF', giant: '#E3CFA8',
};

export const runeId = (family: Family, place: Place): RuneId => `${family}-${place}`;
export const familyOf = (rune: RuneId) => rune.split('-')[0] as Family;
export const runeGlyph = (rune: RuneId) => RUNE_GLYPHS[rune];
export const heartGlyph = (heart: HeartId) => RUNE_GLYPHS[`heart-${heart}`];
export const familyGlyph = (family: Family) => RUNE_GLYPHS[`family-${family}`];

/** What does nothing because of a price (powers/book.ts idleUnder), by name. */
export const idleNames = (idle: readonly (RuneId | Bond)[], t: (key: Line) => string) => idle.map((x) => t(isBond(x) ? `bond.${x}` : `rune.${x}`)).join(' \u00B7 ');

export interface PowersView {
  /** The elements in hand, and the level each other comes at. */
  elements: Record<ElementId, { open: boolean; level: number }>;
  /** Each place: the level it opens at, and the rune in it. */
  places: Record<Place, { open: boolean; level: number; rune: RuneId | null }>;
  /** The runes the player has, each with its tier (1 to TIERS). */
  owned: Partial<Record<RuneId, number>>;
  heart: HeartId | null;
  hearts: readonly HeartId[];
}
export interface PowersActs {
  wear: (place: Place, rune: RuneId | null) => void;
  wake: (heart: HeartId) => void;
}

/** How many runes of each family are worn. */
export function worn(view: PowersView): Record<Family, number> {
  const n: Record<Family, number> = { steel: 0, weave: 0, pull: 0, wild: 0, many: 0 };
  for (const p of PLACES) { const r = view.places[p].rune; if (r) n[familyOf(r)] += 1; }
  return n;
}
