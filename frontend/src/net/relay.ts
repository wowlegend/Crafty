// relay.ts: the way round, when two browsers' networks let no straight link through: a WebSocket each to the site's own
// server, which passes on what they say (api/_coop/relay.js). On it stand the same two pipes a straight link has.
//
// A server lives five minutes, and a phone changes networks, so the pipes outlive the socket: every word that must arrive is
// numbered and kept until the other side says it came, and a new socket begins with what was not heard. `!turn` says that this
// server's time is nearly up: the next socket is opened while this one still carries.
import { ENDS } from '../../api/_coop/relayEnds.js';
import { makeLink } from './link.ts';
import type { Link, Pipe } from './link.ts';

/** The two may come half a minute apart: each has waited for the straight link first, and a slow page waited longer. */
const MEET_MS = 30_000;
/** How long the way may be broken before the friend counts as gone. */
const BROKEN_MS = 20_000;
/** Between one try and the next, and up to as much again: two who keep landing in different servers must not keep step. */
const TRY_MS = 300;
/** The socket moved away from is still heard for this long. */
const LAST_WORDS_MS = 3000;
/** The server says that it is there every two seconds, however busy the friend's page is. After this long without a word the
 *  socket may be dead with nobody told, as when a phone leaves the Wi-Fi: another is opened beside it. */
const SILENT_MS = 6000;
/** A socket that has not found the other side in this long will not. */
const LATE_MS = 8000;
/** Half as many states as a straight link takes: each costs the relay's day (rooms.js) twice, in and out. */
const STATES_MS = 100;
const KEPT = 4000; // words waiting to be heard of

/** Which pair the two are, for a server that keeps each in a place of its own (cloud/pair.ts): a name that tells nobody the code. */
async function placeOf(code: string, id: string): Promise<string> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${id}`)));
  return btoa(String.fromCharCode(...sum)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const pipe = (send: Pipe['send']): { -readonly [K in keyof Pipe]: Pipe[K] } => ({ readyState: 'connecting', bufferedAmount: 0, binaryType: 'arraybuffer', send, onmessage: null, onclose: null, onopen: null });

/** A link by the relay for knock `id` at `code`, which the host has let in. Both sides ask for it when the straight one failed. */
export function relayLink(code: string, id: string, side: 'host' | 'friend'): Link {
  let live: WebSocket | null = null, coming: WebSocket | null = null;
  let over = false, met = false, spent = false;
  let wanted = true, silent = false; // a socket, or another one, and whether only for want of a word on this one
  // How long there has been no socket, how long this one is silent and the next one on its way, in time that this page was awake:
  // one that builds its world stands still for seconds, and finds what came meanwhile only after its timers.
  let broken = 0, quiet = 0, dialling = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let place = '';
  // The words: ours not yet heard of, the last of theirs in order, and theirs that overtook it on a newer socket.
  let said = 0, heard = 0;
  const kept = new Map<number, string>(), ahead = new Map<number, string>();

  const write = (n: number, text: string) => { if (live?.readyState === WebSocket.OPEN) live.send(`${n},${heard},${text}`); };
  const safe = pipe((data) => {
    kept.set(said += 1, String(data));
    if (kept.size > KEPT) { finish(ENDS.over); return; }
    write(said, String(data));
  });
  const fast = pipe((data) => { if (live?.readyState === WebSocket.OPEN) live.send(data); });
  Object.defineProperty(fast, 'bufferedAmount', { get: () => (live?.readyState === WebSocket.OPEN ? live.bufferedAmount : Infinity) });

  function finish(why: number) {
    if (over) return;
    over = true;
    clearTimeout(retry);
    clearInterval(watch);
    if (why === ENDS.spent) link.spent = true;
    for (const ws of [live, coming]) if (ws && ws.readyState <= WebSocket.OPEN) ws.close(ENDS.over);
    safe.readyState = fast.readyState = 'closed';
    safe.onclose?.(new Event('close'));
  }

  function hearWord(text: string) {
    const a = text.indexOf(','), b = text.indexOf(',', a + 1);
    const n = Number(text.slice(0, a)), ack = Number(text.slice(a + 1, b));
    if (a < 1 || b < 0 || !(n > 0) || !(ack >= 0)) return;
    for (const k of kept.keys()) { if (k > ack) break; kept.delete(k); }
    if (n <= heard || n > heard + KEPT) return;
    ahead.set(n, text.slice(b + 1));
    for (let next; (next = ahead.get(heard + 1)) !== undefined;) {
      ahead.delete(heard += 1);
      safe.onmessage?.(new MessageEvent('message', { data: next }));
    }
  }

  function open() {
    clearTimeout(retry);
    if (over || coming) return;
    const ws = coming = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/relay?to=${place}`);
    ws.binaryType = 'arraybuffer';
    dialling = 0;
    ws.onopen = () => ws.send(JSON.stringify({ code, id, side }));
    ws.onclose = ({ code: why }) => gone(ws, why);
    ws.onmessage = ({ data }) => {
      if (over) return;
      if (ws === live) { quiet = 0; if (silent) wanted = silent = false; }
      if (typeof data !== 'string') { fast.onmessage?.(new MessageEvent('message', { data })); return; }
      if (data === '!turn') { if (ws === live) { wanted = true; silent = false; open(); } return; }
      if (data === '!here') return;
      if (data !== '!ready') { hearWord(data); return; }
      if (ws !== coming) return;
      clearTimeout(retry);
      const old = live;
      live = ws;
      coming = null;
      wanted = silent = false;
      quiet = 0;
      if (old) setTimeout(() => old.close(ENDS.again), LAST_WORDS_MS);
      for (const [n, text] of kept) write(n, text);
      if (met) return;
      met = true;
      for (const p of [safe, fast]) { p.readyState = 'open'; p.onopen?.(new Event('open')); }
    };
  }

  /** `ws` is closed, or as good as closed. */
  function gone(ws: WebSocket, why: number) {
    if (over || (ws !== live && ws !== coming)) return; // moved away from
    if (ws === live) { live = null; wanted = true; silent = false; broken = 0; } else coming = null;
    if (why === ENDS.over) { finish(why); return; } // the other side's goodbye
    if (why === ENDS.spent) spent = true; // what is left of the last share carries on
    if (spent) { if (!live) finish(ENDS.spent); return; }
    // A knock the server knows nothing of. Once the two have met it knew, and has had a bad moment.
    if (why === ENDS.no && !met) { finish(why); return; }
    if (!live && broken > (met ? BROKEN_MS : MEET_MS)) { finish(why); return; }
    clearTimeout(retry);
    if (wanted) retry = setTimeout(open, TRY_MS * (1 + Math.random()));
  }

  let lookedAt = Date.now();
  const watch = setInterval(() => {
    const now = Date.now(), awake = Math.min(now - lookedAt, 1500);
    lookedAt = now;
    if (!live) broken += awake;
    quiet += awake;
    dialling += awake;
    if (coming && dialling > LATE_MS) { const ws = coming; gone(ws, ENDS.again); ws.close(); }
    if (!live || quiet < SILENT_MS || wanted || spent) return;
    wanted = silent = true;
    open();
  }, 1000);

  const link = makeLink({ safe, fast, end: () => finish(ENDS.over), wired: () => true }); // what is broken is mended here, or given up
  link.every = STATES_MS;
  link.wire = async () => ({ ms: Math.round(link.rtt), waiting: [live?.bufferedAmount ?? 0, 0] });
  placeOf(code, id).then((to) => { place = to; open(); });
  return link;
}
