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
import type { Ally, Entity, EntityId, Mob } from '../ecs/entity.ts';
import { isCreatureType } from './creatureIds.ts';
import { SNARE_HP_FRAC } from './soulbind.ts';

const UNBINDABLE: ReadonlySet<string> = new Set(['villager']);

/** Whether a creature of `type` may be bound: every mob but the blocklisted. */
export const isBindable = (type: string) => !UNBINDABLE.has(type);

/** Whether this mob may be bound: a bindable type, and no elite (an ember elite or a siege captain fights to the end). */
export const canBind = (entity: Mob | null | undefined): entity is Mob => !!entity && isBindable(entity.type) && !entity.elite && !entity.mission;

/** Whether the snare would take it now: it can be bound, and is weak enough. What wears the snare's jade is what answers yes here. A calm
 *  one that weak has been struck: an Ox stays calm for life, and is half of a Bonehide Bulwark (game/hybrids.ts). */
export const snareTakes = (entity: Mob) => canBind(entity) && entity.health > 0 && entity.health <= SNARE_HP_FRAC * entity.maxHealth;

/** How long a wild one that is weak enough is left standing for whoever could bind it, ms of world time. */
export const SPARED_MS = 10000;
/** What a player's first blow leaves of a healthy one, a share of its health. */
const LEFT = 0.1;
/** What one goes out to catch: a creature of the roster, or a calm beast. */
const isCatch = (e: Mob) => canBind(e) && (!!e.passive || isCreatureType(e.type));

/** Whether the squad leaves `e` alone: the thread is on it (`held`), or it is a catch that is weak enough and has been for less than SPARED_MS. */
export const isSpared = (e: Mob, now: number, held: EntityId | null) => e.id === held || (isCatch(e) && snareTakes(e) && now - (e.ripeAt ??= now) < SPARED_MS);

/**
 * What a blow of `damage` takes of `e` where the player can bind. No sword is so good that one blow takes a catch from healthy to dead, and neither
 * the squad nor a fire that burns on ends one while it is spared: there is always a moment for the thread. The player's own next
 * blow is their choice. `mine`: a blow of theirs, not what seeps on after it.
 */
export function sparing(e: Mob, damage: number, mine: boolean, now: number, held: EntityId | null): number {
  const healthy = isCatch(e) && !snareTakes(e);
  if (mine ? !healthy : !healthy && !isSpared(e, now, held)) return damage;
  return Math.min(damage, Math.max(0, e.health - (mine ? Math.ceil(e.maxHealth * LEFT) : 1)));
}

/** The creatures the player has bound: what the rune Rise has raised for a few seconds takes no place in the squad and is fused with nothing. */
export const bound = <A extends Ally>(allies: readonly A[]): A[] => allies.filter((a) => !a.riseFor);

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
  const excess = (allies?.length || 0) - cap;
  if (excess <= 0) return [];
  const order = [...allies ?? []].sort((a, b) =>
    (Number(!!a.hybridId) - Number(!!b.hybridId)) ||
    ((a.maxHealth || 0) - (b.maxHealth || 0)) ||
    String(a.id).localeCompare(String(b.id)));
  const out = order.slice(0, excess);
  for (const e of out) world.remove(e);
  return out;
}
