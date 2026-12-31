// counts.ts: how far players come, as daily totals and nothing else (cloud/tally.ts). This browser alone knows which words it has said and since which day; what it
// sends is the words. No number for a player, no address, no order in which one player said them: public/privacy.html says so.
import type { Word } from '../data/countWords.ts';

interface Note { /** Its first day, or null: it played before anything was counted. */ first: string | null; /** The day it was last counted. */ day: string; said: Word[] }

const KEY = 'crafty.counts', SITE = 'crafty.neondrop.gg', DAY_MS = 86_400_000, SOON_MS = 20_000;
let note: Note | null = null, waiting: Word[] = [], timer: ReturnType<typeof setTimeout> | undefined;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The machines that try the game count for nobody: `?uncounted` leaves a browser out for good. */
function counts() {
  if (location.hostname !== SITE || navigator.webdriver) return false;
  if (/[?&]uncounted\b/.test(location.search)) localStorage.setItem(KEY, 'no');
  return localStorage.getItem(KEY) !== 'no';
}
function send() {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting.length || !navigator.sendBeacon?.('/api/world?count', JSON.stringify(waiting))) return;
  waiting = [];
}
function say(word: Word) {
  if (!note || waiting.includes(word)) return;
  waiting.push(word);
  timer ??= setTimeout(send, SOON_MS); // a few words, one request
}
/** This browser's player came as far as `word`, for the first time if it is. */
export function count(word: Word) {
  if (!note?.first || note.said.includes(word)) return;
  note.said.push(word);
  try { localStorage.setItem(KEY, JSON.stringify(note)); } catch { return; } // it could not be known again, and would count each time
  say(word);
}

/** The page is open. `before`: there are worlds of this browser's already. */
export function startCounts(before: () => boolean, now = Date.now()) {
  try {
    if (!counts()) return;
    const today = dayOf(now), kept = localStorage.getItem(KEY), was = kept ? JSON.parse(kept) as Note : null;
    note = was && Array.isArray(was.said) ? was : { first: before() ? null : today, day: '', said: [] };
    if (note.day !== today) { note.day = today; localStorage.setItem(KEY, JSON.stringify(note)); say('opened'); }
    count('new');
    const since = note.first ? Math.round((Date.parse(today) - Date.parse(note.first)) / DAY_MS) : 0;
    if (since === 1 || since === 7 || since === 30) count(`day${since}`);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });
    addEventListener('pagehide', send);
  } catch { note = null; } // storage refused: nobody is counted
}
/** @internal */
export function _forget() { note = null; waiting = []; clearTimeout(timer); timer = undefined; }
