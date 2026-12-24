// worldArrival.ts: the page was opened by a link that carries worlds (game/worldCode.ts linkOf). They are put in this browser
// before the game starts, and the newest of them is the one the title offers. The home screen icon opens the address it was
// made at every time, so what a link brought once is not brought again: the world here has moved on since, or was deleted.
import { landWorlds } from './worldCode.ts';
import { readHeroAgain } from './heroes.ts';
import { bootNoteWaits, writeBootNote } from './worldBoot.ts';
import { sessionStore } from './worldSwitch.ts';

const KEY = 'crafty_links_opened', KEPT = 12;
/** A link told from another without keeping it: its length and 32 bits of it. */
function markOf(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length.toString(36)}.${(h >>> 0).toString(36)}`;
}
const opened = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((m) => typeof m === 'string') : []; } catch { return []; } };

/** Bring in what the page's address carries, and take it off the address. Answers what the title is to say of it, or null. */
export async function arriveWithWorlds(): Promise<'menu.brought' | 'menu.noRoom' | 'menu.badLink' | null> {
  const text = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  // A link that did not all fit is marked as such: the next opening brings what fits by then, and only that.
  const mark = markOf(text), partly = `${mark}+`, before = opened(), again = before.includes(partly);
  if (before.includes(mark)) return null;
  const landed = await landWorlds(text, { again });
  if (!landed) return 'menu.badLink';
  readHeroAgain();
  const tab = sessionStore();
  if (!again && landed.ids.length && tab && !bootNoteWaits(tab)) writeBootNote(tab, { world: landed.ids[0], left: true }); // after that, the one played last goes on
  try { localStorage.setItem(KEY, JSON.stringify([landed.full ? partly : mark, ...before.filter((m) => m !== partly)].slice(0, KEPT))); } catch { /* full: at worst it is asked again, and what is here is known by its save */ }
  if (landed.full && !(again && landed.ids.length)) return 'menu.noRoom'; // said once, unless there is nothing of it here
  return landed.had < landed.ids.length ? 'menu.brought' : null; // each was here already
}
