// newHome.ts: the game has moved to an address of its own, and a browser keeps what a page saved under the page's address: only a page at the
// old one can read what was played there. So the old address goes on standing. Opened there, the game takes the worlds and settings along
// behind the `#` of the new address (game/worldCode.ts), where nothing sends them anywhere, and they land beside what is there
// (game/worldArrival.ts). No world is deleted or changed at the old address. More than one link holds goes in several trips.
//
// The old address asks the new one first whether it takes players (public/home.json). While that says no, or does not answer, the game is
// played where it was opened. So the move is made, or taken back, at the new address alone.
import { LINK_HOLDS, packWorlds, worldsWorthTaking } from './worldCode.ts';
import { landsOf } from './worldSaves.ts';
import { bootNoteWaits } from './worldBoot.ts';
import { sessionStore } from './worldSwitch.ts';
import { BRAND } from '../theme/brand.ts';
import type { Line } from '../i18n/i18n.ts';

export const HOME = new URL(BRAND.url).origin;
/** The addresses it had; index.html asks early at the same ones. */
const OLD = ['crafty-game.vercel.app', 'crafty-sand.vercel.app'];
/** At an old address: that the worlds were taken from here once. At the new one: at which old one some still are, or lands of theirs, for want of room here or in the link. */
const TAKEN = 'crafty_moved', LEFT = 'crafty_left_behind';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, v: string | null) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch { /* full or blocked */ } };

/** Whether the new address takes players; null when it does not answer. Who has been there already waits longer for it: here they would find
 *  their worlds as they were before. That longer wait runs beside the page's own (index.html) and not after it: the page is empty till then. */
async function isOpen(): Promise<boolean | null> {
  const longer = read(TAKEN) && navigator.onLine !== false
    ? fetch(`${HOME}/home.json`, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : null) as Promise<{ open?: unknown } | null>).catch(() => null) : null;
  const said = await window.__home ?? await longer;
  return said ? said.open === true : null;
}

/** All that is kept here in as few links as it goes in, the newest world in the first; null when one of them is too long for any. One that is so only with its lands goes
 *  without them, and the page it comes to says that they are still here. */
export async function inLinks(ids: readonly string[], most = LINK_HOLDS, bare = false): Promise<string[] | null> {
  const code = await packWorlds(ids, true, Infinity, bare);
  if (!code) return [];
  if (code.length <= most) return [code];
  if (ids.length < 2) { const less = await packWorlds(ids, false, most); return less && less.length <= most ? [less] : null; }
  const half = Math.ceil(ids.length / 2), first = await inLinks(ids.slice(0, half), most, bare), rest = await inLinks(ids.slice(half), most, bare);
  return first && rest && [...first, ...rest];
}

/**
 * At an old address: go to the new one with everything. True when the page is on its way. Not with a friend's invitation, whose door is
 * at the address it was sent from; not on the way to another world here; not from the home screen icon, which would show the browser's bars
 * from then on; not with `?stay`. `?move` goes whatever the new address says: the title's own way there, and a try before it is open.
 * 'tooBig': one of the worlds fits no link, and none of them goes without it.
 */
export async function moveHome(byIcon = false): Promise<boolean | 'tooBig'> {
  const asked = new URLSearchParams(location.search), from = OLD.indexOf(location.hostname);
  if (from < 0 || ['stay', 'join', 'open'].some((k) => asked.has(k))) return false;
  if (!asked.has('move') && (byIcon || bootNoteWaits(sessionStore()) || !await isOpen())) return false;
  const ids = worldsWorthTaking(), all = await inLinks(ids);
  if (!all) return 'tooBig'; // all of them, or the player stays where they are
  // Where they go in more than one, every world goes before any land: the lands of one would take the room of the next.
  const first = all.length > 1 && ids.some((id) => landsOf(id).length) ? await inLinks(ids, LINK_HOLDS, true) : null, links = [...first ?? [], ...all];
  const trip = Math.min(Math.max(1, Number(asked.get('move')) || 1), links.length);
  asked.delete('move');
  if (links.length) { asked.set('moved', `${trip}.${links.length}.${from}`); write(TAKEN, '1'); }
  location.replace(`${HOME}${location.pathname}${asked.size ? `?${asked}` : ''}${links.length ? `#${links[trip - 1]}` : ''}`);
  return true;
}

const MOVED = /^(\d{1,3})\.(\d{1,3})\.(\d)$/;
const sentBy = (search: string) => (MOVED.exec(new URLSearchParams(search).get('moved') ?? '') ?? []).slice(1).map(Number);
/** Whether this page was sent by an old address with worlds. */
export const hasMoved = (search = location.search) => sentBy(search).length > 0;
/** The address without that. */
export function withoutMoved(search = location.search) { const q = new URLSearchParams(search); q.delete('moved'); return q.size ? `?${q}` : ''; }
/** Where the next of the worlds are fetched from, when what this page was sent with was not all; null when it was. */
export function nextTrip(search = location.search): string | null {
  const [trip, all, from] = sentBy(search), q = new URLSearchParams(search);
  if (!(trip && trip < all && OLD[from])) return null;
  q.delete('moved');
  q.set('move', String(trip + 1));
  return `https://${OLD[from]}/?${q}`;
}

/** The old address where some of the worlds still are, or some of their lands; or null. */
export const leftBehind = () => OLD[Number(read(LEFT) ?? -1)] ?? null;
/** For what this page was sent with: how to note that not all of it landed. A first trip starts the note anew. */
export function noteLeftBehind(search = location.search) {
  const [trip, , from] = sentBy(search);
  if (trip === 1 && read(LEFT) === String(from)) write(LEFT, null);
  return () => write(LEFT, String(from));
}

/** What the title offers beside the worlds that are here: the way to the player's others. */
export async function titleWay(): Promise<{ say: Line; to: string; href: string } | null> {
  if (OLD.includes(location.hostname)) {
    const taken = !!read(TAKEN);
    return taken || await isOpen() ? { say: taken ? 'menu.goHome' : 'menu.move', to: new URL(HOME).host, href: '/?move' } : null;
  }
  const old = leftBehind();
  return old ? { say: 'menu.leftBehind', to: old, href: `https://${old}/?stay` } : null;
}
