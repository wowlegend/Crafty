// tiers.ts: whose a body is, for whatever hurts: nobody may touch the hub's people, and nothing goes for the calm or the dead by itself.
// Why there are three, and who asks, is in targeting.ts.
import type { Mob } from '../ecs/entity.ts';

type Maybe = Mob | null | undefined;

/** The hub questgivers. Nothing may damage these — the hard invariant. */
export function isProtected(e: Partial<Pick<Mob, 'isNPC'>> | null | undefined) {
  return !!(e && e.isNPC);
}

/** Hostile = a legitimate auto-target. Excludes the protected, the passive AND the already-dead —
 *  chain lightning spending one of its three hops on an invisible corpse is the same defect as a
 *  fireball resolving against one. */
export function isHostile(e: Maybe) {
  return !!(e && !isProtected(e) && !e.passive && !isDefeated(e));
}

/**
 * Already dead, or mid-death-dissolve. A killed mob is NOT removed from the ECS at the moment it dies:
 * CombatSystem stamps `dyingUntil` and lets the model dissolve, and the only removal happens inside
 * SpawnerSystem's 1000ms sweep throttle — so a corpse lingers 320-1320ms. `mobsQuery` is
 * `ecs.with('isMob','position','type')`, which carries no health component, so corpses stay in the very
 * list every targeter walks. For most of that window the model is scaled to 0.001, i.e. INVISIBLE.
 */
export function isDefeated(e: Partial<Pick<Mob, 'health' | 'dyingUntil'>> | null | undefined) {
  return !!(e && ((typeof e.health === 'number' && e.health <= 0) || e.dyingUntil));
}
