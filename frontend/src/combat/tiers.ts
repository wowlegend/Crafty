// tiers.ts: whose a body is, for whatever hurts: nobody may touch the people of the land, and nothing goes for the calm or the dead by itself.
import type { Mob } from '../ecs/entity.ts';

type Maybe = Mob | null | undefined;

export function isProtected(e: Partial<Pick<Mob, 'isNPC' | 'type'>> | null | undefined) {
  return !!(e && (e.isNPC || e.type === 'villager'));
}

/** Whatever picks its own target may pick it. */
export function isHostile(e: Maybe) {
  return !!(e && !isProtected(e) && !e.passive && !isDefeated(e));
}

/** Dead or dying: a killed mob stays in the world for a second while it falls. */
export function isDefeated(e: Partial<Pick<Mob, 'health' | 'dyingUntil'>> | null | undefined) {
  return !!(e && ((typeof e.health === 'number' && e.health <= 0) || e.dyingUntil));
}
