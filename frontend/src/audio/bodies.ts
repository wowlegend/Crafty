// bodies.ts: what a monster's body is to a blow, for whoever strikes it, hears it or draws what flies off. Small, since boot carries it.
import { MOB_TYPES } from '../game/mobTypes.ts';
import type { Material } from '../fight/types.ts';
import type { Weapon } from './fightSound.ts';
import type { Element } from '../store/gameState.ts';

const MATERIAL: Readonly<Record<string, Material>> = {
  zombie: 'hide', duskhound: 'hide', skeleton: 'bone', spider: 'chitin', skitterling: 'chitin', moss_brute: 'stone', emberhusk: 'ember',
  oreheart: 'stone', sworn: 'stone', // the caves' giant and the kneeling knight
};
/** What a mob's body is, to the ear: anything not listed is flesh. */
export const materialOf = (type: string): Material => MATERIAL[type] ?? 'flesh';
/** What the player strikes with as each beast (game/beasts.ts), whatever is in the bag. */
export const BEAST_ARM: Readonly<Record<Element, Weapon>> = { fire: 'claws', lightning: 'claws', ice: 'bulk', arcane: 'bulk' };
/** A mob's bulk against a man's, along one side: a husk is 1. */
export function sizeOf(type: string) {
  const [x, y, z] = MOB_TYPES[type]?.bodySize ?? [0.8, 1.6, 0.5];
  return Math.min(3, Math.max(0.5, Math.cbrt((x * y * z) / 0.64)));
}
