// elements.ts: what the elements are. Four are cast; water comes from the world. Pure.
import type { DamageKind } from '../GameMethods.ts';
import type { Mob } from '../ecs/entity.ts';
import { isMighty } from '../game/eliteRank.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import type { Art } from '../game/weapons.ts';

export type Element = 'fire' | 'frost' | 'storm' | 'void' | 'water';
/** What a blow is drawn and counted as: an element, plain steel, or the gold light of a wonder in a weapon (wonders.ts). */
export type Tint = Element | 'steel' | 'dust' | 'gold';
/** In the order friends' browsers name them by (mirror.ts). */
export const TINTS = ['fire', 'frost', 'storm', 'void', 'water', 'steel', 'dust', 'gold'] as const satisfies readonly Tint[];
/** The element in it, if there is one. */
export const elementOf = (t: Tint): Element | null => (t === 'steel' || t === 'dust' || t === 'gold' ? null : t);
export const CAST = ['fire', 'frost', 'storm', 'void'] as const;
export type Cast = (typeof CAST)[number];
/** What each costs to cast, in mana. A stream's is a second of it; a great one's is on top of the quick one that began it. */
export const COST: Readonly<Record<Cast, { quick: number; great: number }>> = Object.freeze({
  fire: { quick: 10, great: 15 }, frost: { quick: 8, great: 18 }, storm: { quick: 12, great: 14 }, void: { quick: 14, great: 10 },
});

/** What damageMob calls a blow of it (GameMethods DAMAGE_KINDS). */
export const KIND: Readonly<Record<Tint, DamageKind>> = Object.freeze({ steel: 'physical', dust: 'physical', gold: 'physical', fire: 'fireball', frost: 'iceball', storm: 'lightning', void: 'arcane', water: 'physical' });
/** The spell an old save, a friend's browser of before, or a quest means by it. */
export const SPELL: Readonly<Record<Cast, 'fireball' | 'iceball' | 'lightning' | 'arcane'>> = Object.freeze({ fire: 'fireball', frost: 'iceball', storm: 'lightning', void: 'arcane' });
const OF_SPELL: Readonly<Record<string, Cast>> = Object.freeze({ fireball: 'fire', iceball: 'frost', lightning: 'storm', arcane: 'void' });
export const castOf = (spell: unknown): Cast => (typeof spell === 'string' && Object.hasOwn(OF_SPELL, spell) ? OF_SPELL[spell] : 'fire');

/** What the quick spell of each takes from whom it strikes full on, as a share of the player's light blow; the gear page shows it. */
export const QUICK_SHARE: Readonly<Record<Cast, number>> = Object.freeze({ fire: 1.15, frost: 1, storm: 0.95, void: 0.6 });

/** Its light: `core` where it is hottest, `glow` round it, `deep` at its edge (linear colours are made from these). */
export const LIGHT: Readonly<Record<Tint, { core: string; glow: string; deep: string }>> = Object.freeze({
  steel: { core: '#FFFFFF', glow: '#C9D6E6', deep: '#7C8CA3' },
  dust: { core: '#D8CBB4', glow: '#A89A86', deep: '#6E6252' },
  gold: { core: '#FFF6D8', glow: '#FFC65A', deep: '#C47A12' },
  fire: { core: '#FFF0C2', glow: '#FF8A2E', deep: '#D8320A' },
  frost: { core: '#EAFBFF', glow: '#4FC3F2', deep: '#1F66C8' },
  storm: { core: '#EEF4FF', glow: '#5C8CFF', deep: '#4A34E8' },
  void: { core: '#F3DCFF', glow: '#A45CFF', deep: '#3C0F86' },
  water: { core: '#E6FBFF', glow: '#66C9E0', deep: '#1E6E92' },
});

/** The element a weapon is made of, whatever was last cast. */
const OF_ART: Partial<Record<Art, Cast>> = { burn: 'fire', freeze: 'frost', chill: 'frost', chain: 'storm' };
export const elementOfArt = (art: Art | null | undefined): Cast | null => (art ? OF_ART[art] ?? null : null);

/** What a kind of monster is made of: an Emberhusk is a fire that walks. */
export const bornOf = (e: Pick<Mob, 'type'>): Element | null => (e.type === 'emberhusk' ? 'fire' : null);

/**
 * How much of a state one touch puts on it: 1 is a man's weight. Small ones fill at once, big ones slowly, and the
 * strongest most slowly, so no state decides the fight with them. Its kind says how big it is (as in game/poise.ts), and not the health a night gave
 * it: from the second night on it took three fireballs to light a Husk that one lit by day.
 */
export function yields(e: Parameters<typeof isMighty>[0] & Pick<Mob, 'type'>): number {
  if (isMighty(e)) return 0.2;
  if (e.elite) return 0.6;
  return Math.min(1.6, Math.max(0.35, 100 / (MOB_TYPES[e.type]?.health || 100)));
}
