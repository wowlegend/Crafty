// mobDamage.ts: what a mob's blow hands damagePlayer(amount, source, from, key). The key is the mob's own, not its kind's, so a
// pack of six is six attackers: a player struck by one is not safe from the others for that blow's grace.
import type { Place } from '../types/place.ts';

/** One mob's blow, as the mind sends it and as a friend's browser passes it on. */
export interface Attack { id: number; type: string; damage: number; position: Place }

export const mobLockoutKey = (attack: Pick<Attack, 'id'>) => `mob:${attack.id}`;

export function damageArgsForAttack(attack: Attack): [damage: number, type: string, from: Place, key: string] {
  return [attack.damage, attack.type, attack.position, mobLockoutKey(attack)];
}
