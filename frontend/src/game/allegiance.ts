/**
 * allegiance.js — S2-B3-M3: the allegiance seam. Converting a mob into an ally is a miniplex
 * COMPONENT SWAP (isMob -> isAlly): queries re-index synchronously, so the entity atomically
 * exits mobsQuery — which the worker serializer, the per-message apply map (rebuilt fresh),
 * the >100u cull, the spawn-cap count, the minimap hostile
 * count, and the player melee cone ALL read live. One op, five hostile surfaces exited by
 * construction (design §1; the invariant tests pin this construction against future caching).
 * The villager (quest NPC) is blocklisted here — the deepest layer (design §4).
 */
import type { World } from 'miniplex';
import type { Ally, Entity, Mob } from '../ecs/entity.ts';

const UNBINDABLE: ReadonlySet<string> = new Set(['villager']);

/** Whether a creature of `type` may be bound: every mob but the blocklisted. */
export const isBindable = (type: string) => !UNBINDABLE.has(type);

/** Whether this mob may be bound: a bindable type, and no elite (an ember elite or a siege captain fights to the end). */
export const canBind = (entity: Mob | null | undefined): entity is Mob => !!entity && isBindable(entity.type) && !entity.elite && !entity.mission;

/** Those of `allies` that are bound: the squad, without whom a rune has only raised for a while (powers/rise.ts). */
export const boundOf = <A extends Ally>(allies: readonly A[]): readonly A[] => (allies.some((a) => a.riseFor) ? allies.filter((a) => !a.riseFor) : allies);

/** convertMobToAlly(world, entity) -> the same entity (now an ally) or null (refused). */
export function convertMobToAlly(world: World<Entity>, entity: Mob | null | undefined): Mob | null {
  if (!entity || !entity.isMob || !canBind(entity)) return null;
  world.removeComponent(entity, 'isMob');
  world.addComponent(entity, 'isAlly', true);
  entity.baseType = entity.type;        // the fusion-lookup key (M6) survives re-tints
  entity.health = entity.maxHealth;     // binding mends — the creature joins whole (design §2)
  entity.isAggro = false;               // no lingering hostility flag
  return entity;
}

/**
 * releaseOverCap(world, allies, cap) -> the entities released (removed from the world).
 *
 * The squad cap is an INVARIANT, not a gate on new binds only (QUEUE R1.4): a respec that refunds Pack
 * Warden lowers the cap, and a squad above it must shrink, or the refund is a free, repeatable exploit —
 * take Pack Warden, bind a third, respec, keep it. Released creatures DEPART (the bond breaks) rather than
 * turning hostile at your side, which would punish a menu choice with a fight.
 *
 * Who leaves is deterministic: plain binds before hybrids (a fusion cost 50 Soul), then the weakest
 * (lowest maxHealth), then by id. `allies` is not mutated by the sort — miniplex re-indexes on remove.
 */
export function releaseOverCap<A extends Ally>(world: World<Entity>, allies: readonly A[] | null | undefined, cap: number): A[] {
  const bound = boundOf(allies ?? []), excess = bound.length - cap;
  if (excess <= 0) return [];
  const order = [...bound].sort((a, b) =>
    (Number(!!a.hybridId) - Number(!!b.hybridId)) ||
    ((a.maxHealth || 0) - (b.maxHealth || 0)) ||
    String(a.id).localeCompare(String(b.id)));
  const out = order.slice(0, excess);
  for (const e of out) world.remove(e);
  return out;
}
