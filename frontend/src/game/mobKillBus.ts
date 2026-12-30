// mobKillBus.ts: a mob died. Every death is told here once, an ally's too, with whose blow it was.
import type { Mob } from '../ecs/entity.ts';
import type { DamageSource } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { EVENTS, on, emit } from './eventBus.ts';

/** Hears of every kill; the return takes `cb` off. `mob` is null from a teller that has none. */
export function subscribeMobKill(cb: (mobType: string, at: Triple, source: DamageSource, mob?: Mob | null) => void) {
  return on(EVENTS.mobKill, cb);
}

export function emitMobKill(mobType: string, position: Triple, source: DamageSource = 'player', entity: Mob | null = null) {
  emit(EVENTS.mobKill, mobType, position, source, entity);
}
