// swallowed.ts: what a Lockjaw that sat among the chests has eaten: all of a gold chest, which it gives up as soon as it is beaten, whether it is then bound or
// killed. Each player's page watches the ones it saw wake, as each opens a chest for themselves.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { simStream } from '../game/simRandom.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';

const LOOT = simStream('loot');
/** One that was this weak as it left the world was beaten; any other only went out of sight. */
const WEAK = 0.4;
const fed = new Map<Mob, { at: Triple; weak: boolean }>(), waking: { x: number; z: number; left: number }[] = [];

/** One wakes at (x, z): the leader's page puts it down, which may take a moment. */
export const wokeAt = (x: number, z: number) => { waking.push({ x, z, left: 40 }); };

/** Several times a second. */
export function watchFed() {
  for (let i = waking.length - 1; i >= 0; i--) {
    const w = waking[i], it = mobsQuery.entities.find((e) => (e.type === 'lockjaw' || e.type === 'vaultmaw') && !fed.has(e) && Math.hypot(e.position.x - w.x, e.position.z - w.z) < 5);
    if (it) fed.set(it, { at: [w.x, it.position.y, w.z], weak: false });
    if (it || --w.left <= 0) waking.splice(i, 1);
  }
  for (const [e, was] of fed) {
    const here = mobsQuery.entities.includes(e);
    if (here) { was.at = [e.position.x, e.position.y, e.position.z]; was.weak = e.health < e.maxHealth * WEAK; }
    if (here && e.health > 0 && e.beatenUntil === undefined) continue;
    fed.delete(e);
    if (was.weak || e.isAlly || e.beatenUntil !== undefined) GameMethods.pour?.('gold', was.at, LOOT, 0.12);
  }
}
