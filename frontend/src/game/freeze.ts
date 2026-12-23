// freeze.ts: how cold holds a monster: the slow stamped on it by whatever chilled it (powers/states.ts, game/frost.ts). Pure.
import type { Mob } from '../ecs/entity.ts';

/** The active spell-slow factor for a mob entity (1 = none / expired / malformed). */
export function spellSlowFactor(entity: Pick<Mob, 'spellSlowUntil' | 'spellSlowMult'> | null | undefined, now: number): number {
  if (!entity || entity.spellSlowUntil == null || now >= entity.spellSlowUntil) return 1;
  const m = entity.spellSlowMult;
  return typeof m === 'number' && m >= 0 && m <= 1 ? m : 1;
}

/** Frozen where it stands, until the ice lets go: it neither walks nor strikes. */
export const heldByIce = (entity: Pick<Mob, 'spellSlowUntil' | 'spellSlowMult'> | null | undefined, now: number): boolean => spellSlowFactor(entity, now) === 0;
