// traits.ts: what makes one of a common kind its own fight. From the second day on a few of them have an answer to the one thing a player
// does to everything (all the spells, then a great blow), and one new one comes with each day: a shield that spells break on; one that
// leaps at whoever stands still holding a blow; one in plate that is only open after its own great blow; and one that hangs back and mends
// the rest. Each wears it where a child sees it at once (render/TraitLook.tsx). And from level five there is now and then a marked one, stronger
// by one thing, in its own colour, that pays well. Pure.
import type { Mob } from '../ecs/entity.ts';
import { KINDS, kindOf, type Kind, type Move } from './mobMoves.ts';
import { GIFTS } from './dark.ts';

export const TRAITS = ['ward', 'pounce', 'plate', 'mend'] as const;
export type Trait = (typeof TRAITS)[number];
export const AFFIXES = ['quick', 'thorns', 'split', 'storm'] as const;
export type Affix = (typeof AFFIXES)[number];
export const isTrait = (v: unknown): v is Trait => (TRAITS as readonly unknown[]).includes(v);
export const isAffix = (v: unknown): v is Affix => (AFFIXES as readonly unknown[]).includes(v);

/** Which kinds each comes on. */
export const TRAIT_ON: Readonly<Record<Trait, readonly string[]>> = {
  ward: ['zombie', 'emberhusk'], pounce: ['spider', 'duskhound'], plate: ['zombie', 'emberhusk'], mend: ['skeleton'],
};
/** The health and the harm of one, times its kind's: it is a little more than its fellows, and pays as much more. */
export const TRAIT_STATS: Readonly<Record<Trait, { hp: number; damage: number }>> = {
  ward: { hp: 1.15, damage: 1 }, pounce: { hp: 1.1, damage: 1 }, plate: { hp: 1.35, damage: 1.1 }, mend: { hp: 0.9, damage: 0.7 },
};

const { zombie, emberhusk, spider, duskhound, skeleton } = KINDS;
const only = (kind: Kind, moves: Record<string, Partial<Move>>, more: Partial<Kind> = {}): Kind => ({
  ...kind, ...more, moves: { ...kind.moves, ...Object.fromEntries(Object.entries(moves).map(([k, m]) => [k, { ...kind.moves[k], ...m }])) },
});
/** One in plate has one blow, both fists or the whole blade from overhead: long told, worth a parry or a step aside, and then it stands there. */
const GREAT_BLOW: Move = { how: 'swing', from: 0, to: 2.6, reach: 3.1, windup: 980, rest: 2500, cool: 500, hurt: 2.1 };
const PLATED = (kind: Kind, name: string): Kind => ({ ...kind, hold: 3.2, near: 1.25, run: 2.4, moves: { [name]: GREAT_BLOW } });
/** How they fight, where that is not as their kind does. */
const FIGHTS: Partial<Record<Trait, Record<string, Kind>>> = {
  pounce: {
    spider: only(spider, { leap: { from: 2.2, to: 11, speed: 19, windup: 460, rest: 950, hurt: 1.6 } }),
    duskhound: only(duskhound, { rush: { from: 2.4, to: 12, speed: 21, past: 1.5, windup: 440, rest: 950, hurt: 1.5 } }),
  },
  plate: { zombie: PLATED(zombie, 'slam'), emberhusk: PLATED(emberhusk, 'swing') },
  mend: { skeleton: { ...only(skeleton, { shoot: { again: 5200, weight: 0.5 }, hop: { from: 0, to: 5.5, again: 2600 } }), hold: 13 } },
};
export const kindFor = (type: string, trait?: string | null): Kind => (trait && FIGHTS[trait as Trait]?.[type]) || kindOf(type);
/** The most any move multiplies a monster's own damage by, whatever it wears. */
export const HARDEST = Math.max(...[kindOf(''), ...Object.values(KINDS), ...Object.values(FIGHTS).flatMap((of) => Object.values(of))].flatMap((k) => Object.values(k.moves).map((m) => m.hurt ?? 1)));
/** The move a pouncer answers a held blow with. */
export const pounceOf = (type: string) => (type === 'spider' ? 'leap' : 'rush');

/** A blow this heavy, in light ones, is a great one: it goes through a shield, and thorns do not prick it. */
export const GREAT_BLOWS = 1.9;
/** The numbers the fight asks for (systems/traitFight.ts). */
export const TRAIT = Object.freeze({
  /** What a light blade does to one behind its shield, and what any blow does to one in its plate, and to one whose plate stands open. */
  onShield: 0.3, onPlate: 0.22, open: 1.6, staggerMs: 1300,
  /** A mender: how often, how much of a whole health, how far. */
  mendMs: 2600, mends: 0.16, mendM: 14,
  /** Thorns, of the player's whole health; the halves of one that splits; how often a storm answers, how wide and how late. */
  thorns: 0.045, half: { hp: 0.32, size: 0.68 }, stormMs: 3600, stormM: 2.3, stormWarnMs: 950,
});
export const AFFIX_STATS: Readonly<Record<Affix, { speed: number; windup: number }>> = {
  quick: { speed: 1.35, windup: 0.74 }, thorns: { speed: 1, windup: 1 }, split: { speed: 1, windup: 1 }, storm: { speed: 1.05, windup: 1 },
};
/** The colour each marked one is known by: the ring it stands in. */
export const AFFIX_TINT: Readonly<Record<Affix, string>> = { quick: '#8FE9FF', thorns: '#7BE05A', split: '#FF86D6', storm: '#B9A2FF' };

/** Whether one in plate is open: it reels, or is gathering itself after its blow. One that another page runs shows no more of its move here than when
 *  it last struck. */
export const plateOpen = (e: Partial<Pick<Mob, 'staggerUntil' | 'actPhase' | 'remote' | 'lastAttackTime'>>, now: number) =>
  (e.staggerUntil ?? 0) > now || e.actPhase === 'rest' || (!!e.remote && !!e.lastAttackTime && now - e.lastAttackTime < GREAT_BLOW.rest);
/** Whether a blow that comes from `from` meets the shield: it covers all but the back. */
export const facesBlow = (e: Pick<Mob, 'position' | 'rotation'>, from: { x: number; z: number }) => {
  const x = from.x - e.position.x, z = from.z - e.position.z, d = Math.hypot(x, z) || 1;
  return (x * Math.sin(e.rotation) + z * Math.cos(e.rotation)) / d > -0.25;
};

/** Which traits there are on the `day`th day (0 the first): one more each. */
export const traitsOn = (day: number): readonly Trait[] => TRAITS.slice(0, Math.max(0, day));
/** The trait of one of `type` on `day`, by two rolls in 0..1: the newest is met most. Null for most: `share` of those who could have one do. */
export function rollTrait(type: string, day: number, roll: number, which: number, share = GIFTS): Trait | null {
  const fit = traitsOn(day).filter((t) => TRAIT_ON[t].includes(type));
  if (!fit.length || roll >= share) return null;
  return fit[which < 0.6 ? fit.length - 1 : Math.floor(((which - 0.6) / 0.4) * fit.length)] ?? null;
}
export const MARKED_FROM_LEVEL = 5;
const MARKED_SHARE = 0.07;
const MARKED_ON = ['zombie', 'emberhusk', 'spider', 'duskhound', 'skeleton', 'moss_brute'];
/** The mark of a wild one of `type` before a player of `level`. */
export function rollAffix(type: string, level: number, roll: number, which: number): Affix | null {
  return level >= MARKED_FROM_LEVEL && MARKED_ON.includes(type) && roll < MARKED_SHARE ? AFFIXES[Math.min(AFFIXES.length - 1, Math.floor(which * AFFIXES.length))] : null;
}
/** Dress one that is about to stand. */
export function dress(e: Mob, trait: Trait | null, affix: Affix | null) {
  if (trait) {
    const { hp, damage } = TRAIT_STATS[trait];
    e.trait = trait;
    e.health = e.maxHealth = Math.round(e.maxHealth * hp);
    e.damage = Math.round(e.damage * damage);
  }
  if (affix) { e.affix = affix; e.speed *= AFFIX_STATS[affix].speed; }
}
