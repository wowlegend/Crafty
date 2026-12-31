// swallowed.ts: what a Lockjaw that sat among the chests has eaten: all of a gold chest, which it gives up as soon as it is beaten, whether it is then bound or
// killed. Each player's page watches the ones it saw wake, as each opens a chest for themselves.
import type { EntityId, Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { simStream } from '../game/simRandom.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';

const LOOT = simStream('loot');
/** One that was this weak as it left the world was beaten; any other only went out of sight. */
const WEAK = 0.4;
const fed = new Map<Mob, { at: Triple; weak: boolean }>();
/** Those that are up and not seen here yet, by their ids, and how many looks each is still waited for. */
const waking = new Map<EntityId, number>();

/** The one of this id has woken. The leader's page put it down, and it may take a moment to come here. */
export const woke = (id: EntityId) => { waking.set(id, 40); };

/** Several times a second. */
export function watchFed() {
  for (const [id, left] of waking) {
    const it = mobsQuery.entities.find((e) => e.id === id);
    if (it) fed.set(it, { at: [it.position.x, it.position.y, it.position.z], weak: false });
    if (it || left <= 1) waking.delete(id); else waking.set(id, left - 1);
  }
  for (const [e, was] of fed) {
    const here = mobsQuery.entities.includes(e);
    if (here) { was.at = [e.position.x, e.position.y, e.position.z]; was.weak = e.health < e.maxHealth * WEAK; }
    if (here && e.health > 0 && e.beatenUntil === undefined) continue;
    fed.delete(e);
    if (was.weak || e.isAlly || e.beatenUntil !== undefined) GameMethods.pour?.('gold', was.at, LOOT, 0.12);
  }
}
