import { World, type Query } from 'miniplex';
import type { Ally, Entity, LootDrop, Mob, XpOrb } from './entity.ts';

/** Everything that stands in the world and is not terrain. */
export const ecs = new World<Entity>();

/** Every entity carrying `needs`, which is how a query knows whole monsters from whole drops. */
const all = <T>(...needs: (keyof Entity)[]) => ecs.with(...needs) as unknown as Query<T>;

export const mobsQuery = all<Mob>('isMob', 'position', 'type');
// Allies are a separate archetype and deliberately not 'isMob', so every hostile surface (the AI worker, the cull, the spawn
// cap, the melee cone) leaves them out by the query itself.
export const alliesQuery = all<Ally>('isAlly', 'position', 'type');
// A friend's squad, drawn beside them here and nothing more (net/partySync.js).
export const companionsQuery = all<Ally>('isCompanion', 'position', 'type');
// The player's own creatures that stay in the village (pets/homeCreatures.ts).
export const residentsQuery = all<Ally>('isResident', 'position', 'type');
export const lootDropsQuery = all<LootDrop>('isLootDrop', 'position', 'item', 'xp');
/** Of the drops, a lord's crates: they are drawn and cast by themselves (night/spoilsViews.tsx). */
export const cratesQuery = all<LootDrop>('isLootDrop', 'crate', 'position', 'item', 'xp');
export const xpOrbsQuery = all<XpOrb>('isXPOrb', 'position', 'amount');
