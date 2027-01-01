// allegiance.ts: a mob becomes an ally by a swap of components (isMob for isAlly), so in the same moment it leaves everything that reads the mobs:
// the AI, the cull, the spawn count, the minimap, the blade.
import type { World } from 'miniplex';
import type { Ally, Entity, Mob } from '../ecs/entity.ts';
import { SNARE_HP_FRAC } from './soulbind.ts';

const UNBINDABLE: ReadonlySet<string> = new Set(['villager']);

/** Whether a creature of `type` may be bound: every mob but the blocklisted. */
export const isBindable = (type: string) => !UNBINDABLE.has(type);

/** Whether this mob may be bound: a bindable type, no elite (an ember elite or a siege captain fights to the end), and no lord's lamp, which is a thing. */
export const canBind = (entity: Mob | null | undefined): entity is Mob => !!entity && isBindable(entity.type) && !entity.elite && !entity.mission && !entity.missionLamp;

/** Whether the snare would take it now: it can be bound, and is weak enough. What wears the snare's jade is what answers yes here. A calm
 *  one that weak has been struck: an Ox stays calm for life, and is half of a Bonehide Bulwark (game/hybrids.ts). */
export const snareTakes = (entity: Mob) => canBind(entity) && entity.health > 0 && entity.health <= SNARE_HP_FRAC * entity.maxHealth;

/** The creatures the player has bound: what the rune Rise has raised for a few seconds takes no place in the squad and is fused with nothing. */
export const bound = <A extends Ally>(allies: readonly A[]): A[] => allies.filter((a) => !a.riseFor);

/** The mob, now an ally and whole again; null for one that cannot be bound. */
export function convertMobToAlly(world: World<Entity>, entity: Mob | null | undefined): Mob | null {
  if (!entity || !canBind(entity)) return null;
  world.removeComponent(entity, 'isMob');
  world.addComponent(entity, 'isAlly', true);
  entity.baseType = entity.type; // what a fusion looks up, whatever becomes of `type`
  entity.health = entity.maxHealth;
  entity.isAggro = false;
  return entity;
}

/**
 * Lets go of the allies over `cap`, and returns them: a respec that gives back Pack Warden lowers it. They depart and do not turn on the
 * player. Plain creatures go before fused ones and before a starlit one, then the weakest, then by id.
 */
export function releaseOverCap<A extends Ally>(world: World<Entity>, allies: readonly A[], cap: number): A[] {
  const excess = allies.length - cap;
  if (excess <= 0) return [];
  const order = [...allies].sort((a, b) =>
    (Number(!!a.hybridId) - Number(!!b.hybridId)) ||
    (Number(!!a.starlit) - Number(!!b.starlit)) ||
    (a.maxHealth - b.maxHealth) ||
    String(a.id).localeCompare(String(b.id)));
  const out = order.slice(0, excess);
  for (const e of out) world.remove(e);
  return out;
}
