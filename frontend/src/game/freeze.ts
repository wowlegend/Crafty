// freeze.ts: how cold holds a monster: the slow stamped on it by whatever chilled it (powers/states.ts, game/frost.ts).
import type { Mob } from '../ecs/entity.ts';

/** How fast it still goes, 1 for one that is not slowed. */
export function spellSlowFactor({ spellSlowUntil, spellSlowMult }: Pick<Mob, 'spellSlowUntil' | 'spellSlowMult'>, now: number): number {
  return spellSlowUntil && now < spellSlowUntil ? spellSlowMult ?? 1 : 1;
}

/** Frozen where it stands, until the ice lets go: it neither walks nor strikes. */
export const heldByIce = (entity: Pick<Mob, 'spellSlowUntil' | 'spellSlowMult'> | null, now: number): boolean => !!entity && spellSlowFactor(entity, now) === 0;
