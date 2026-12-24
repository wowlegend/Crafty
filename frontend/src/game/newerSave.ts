// newerSave.ts: a world saved by a newer game than the one this page runs. The copy kept on the device can be older than the game its player last
// had over the line (src/pwa/sw.js), and what it does not know it drops as it loads: the next save would then be without a creature, a rune or a relic's
// tier the player had won. So each save says when its game was built, and an older game opens a newer one's world only where it gives back all that was
// in it. By its date alone every other world would stay shut on a train: several versions a day go out, and hardly one has something new to save.
import { builtAt } from '../utils/builtAt.ts';

/** Thrown by the load (store/save.ts): the world is whole, and this game may not have it. */
export class NewerSave extends Error {}

export const byNewerGame = (save: { built?: string | undefined }) => (save.built ?? '') > (builtAt() ?? '\uffff');

/** What is the list's and not the world's, and what passes: a wound, the dragon's fight and a night's siege are worked out anew by any load. */
const ASIDE = new Set(['id', 'name', 'created_at', 'saved_at', 'is_owner', 'is_public', 'save_name', 'built', 'health', 'mana', 'bossState', 'siege']);

/** Whether something in `was`, a save as it lies in the storage, is gone or less in `is`, the same one read and written back. An empty thing is none, and
 *  more is no loss: a load may give what an older save did without. */
export function leavesOut(was: unknown, is: unknown): boolean {
  if (!was) return false;
  if (typeof was === 'number') return !(typeof is === 'number' && is >= was);
  if (typeof was !== 'object') return typeof was === 'string' ? is !== was : is === undefined;
  // A list of names may come back in another order, never a shorter one.
  if (Array.isArray(was)) { const back: unknown[] = Array.isArray(is) ? is : []; return was.length > back.length || was.some((held, i) => (typeof held === 'string' ? !back.includes(held) : leavesOut(held, back[i]))); }
  const back = (is && typeof is === 'object' ? is : {}) as Record<string, unknown>;
  return Object.entries(was).some(([key, held]) => !ASIDE.has(key) && leavesOut(held, back[key]));
}
