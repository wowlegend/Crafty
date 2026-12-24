// worldArrival.ts: the page was opened by a link that carries worlds (game/worldCode.ts linkOf). They are put in this browser
// before the game starts, and the newest of them is the one the title offers. The home screen icon opens the address it was
// made at every time, so what a link brought once is not brought again: the world here has moved on since, or was deleted.
import { useGameStore } from '../store/useGameStore.tsx';
import { landWorlds } from './worldCode.ts';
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

/** Bring in what the page's address carries, and take it off the address. */
export async function arriveWithWorlds() {
  const text = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  const mark = markOf(text), before = opened();
  if (before.includes(mark)) return;
  const landed = await landWorlds(text);
  const tab = sessionStore();
  if (!landed || landed.full > 0) useGameStore.setState({ titleNotice: landed ? 'menu.noRoom' : 'menu.badLink' });
  if (!landed?.ids.length) return;
  if (!landed.full) { useGameStore.setState({ titleNotice: 'menu.brought' }); try { localStorage.setItem(KEY, JSON.stringify([mark, ...before].slice(0, KEPT))); } catch { /* full: at worst it is asked again, and what is here is known by its save */ } }
  if (tab && !bootNoteWaits(tab)) writeBootNote(tab, { world: landed.ids[0], left: true });
}
