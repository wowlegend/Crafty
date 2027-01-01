// worldArrival.ts: the page was opened by a link that carries worlds (game/worldCode.ts linkOf). They are put in this browser
// before the game starts, and the newest of them is the one the title offers. The home screen icon opens the address it was
// made at every time, so what a link brought once is not brought again: the world here has moved on since, or was deleted.
import { landsAllHere, landWorlds } from './worldCode.ts';
import { hasMoved, leftBehind, noteLeftBehind, withoutMoved } from './newHome.ts';
import { readHeroAgain } from './heroes.ts';
import { readLookAgain } from './looks.ts';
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
export async function arriveWithWorlds(): Promise<'menu.moved' | 'menu.brought' | 'menu.noRoom' | 'menu.landsStay' | 'menu.badLink' | null> {
  const text = location.hash, moved = hasMoved(); // from the address the game had before, which sends them again whenever it is opened
  const trouble = moved && noteLeftBehind();
  history.replaceState(null, '', location.pathname + withoutMoved());
  // A link that did not all fit is marked as such: the next opening brings what fits by then, and only that.
  const mark = markOf(text), partly = `${mark}+`, before = opened(), again = moved || before.includes(partly);
  if (before.includes(mark)) return null;
  const landed = await landWorlds(text, { again, moved });
  if (trouble && (!landed || landed.full || !landsAllHere(landed))) { trouble(); if (!landed) return null; } // the title says where they are (newHome.ts titleWay)
  if (!landed) return 'menu.badLink';
  readHeroAgain();
  readLookAgain();
  const tab = sessionStore();
  if (!again && landed.ids.length && tab && !bootNoteWaits(tab)) writeBootNote(tab, { world: landed.ids[0], left: true }); // after that, the one played last goes on
  try { localStorage.setItem(KEY, JSON.stringify([landed.full || landed.short || (moved && landed.stayed) ? partly : mark, ...before.filter((m) => m !== partly)].slice(0, KEPT))); } catch { /* full: at worst it is asked again, and what is here is known by its save */ }
  if (landed.full && !moved && !(again && landed.ids.length)) return 'menu.noRoom'; // said once, unless there is nothing of it here
  const news = landed.had < landed.ids.length;
  if (!moved && !landsAllHere(landed) && (news || !again)) return 'menu.landsStay';
  if (!news) return null; // each was here already
  return moved ? (leftBehind() === null ? 'menu.moved' : null) : 'menu.brought';
}
