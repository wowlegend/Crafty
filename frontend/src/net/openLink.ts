// openLink.ts: the way into a world open to strangers (cloud/world.ts): one WebSocket to the site's own server, and on it the two pipes
// a link has. A word is text and a state is bytes. No player's browser meets another's, so none sees an address.
import { ENDS } from '../../api/_coop/relayEnds.js';
import { makeLink } from './link.ts';
import type { Link, Pipe } from './link.ts';
import { builtIn, openHome } from './openSelf.ts';

const DIAL_MS = 10_000;
/** Ten states a second: each costs the world's day. */
const STATES_MS = 100;
/** The open world this browser was last in; where their house stands is openSelf.ts's to know. */
const WORLD_KEY = 'crafty.openWorld', NAME = /^open-\d{1,4}$/;

/** Whether this site has open worlds: it answers a plain question with "ask by a socket", or that they are closed for today. */
export const openHere = () => fetch('/api/world', { cache: 'no-store' }).then((r) => ({ all: r.status === 426 || r.status === 429, villages: r.headers.get('x-villages') === 'yes' }));
export const openToAll = () => openHere().then((has) => has.all);
/** They are in world `name`, where `n` blocks of their house stand. Whether their house is in another, which had no room. */
export function rememberWorld(name: string, n: number): boolean {
  if (!NAME.test(name)) return false;
  try { localStorage.setItem(WORLD_KEY, name); } catch { /* the fullest, next time */ }
  builtIn(name, n);
  return (openHome()?.name ?? name) !== name;
}
function lastWorld() { try { const name = openHome()?.name ?? localStorage.getItem(WORLD_KEY) ?? ''; return NAME.test(name) ? `?world=${name}` : ''; } catch { return ''; } }

/** A link into the world `to`, or the one they were last in, or whichever has room; or why there is none. `not`: worlds that just would not have them. */
export async function openLink(not: readonly string[] = [], to: string | null = null): Promise<Link | 'full' | 'spent' | 'used' | 'gone' | 'closed'> {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/world${not.length ? `?not=${not.join()}` : to ? `?world=${to}` : lastWorld()}`);
  ws.binaryType = 'arraybuffer';
  const pipe = () => ({ readyState: 'open' as RTCDataChannelState, get bufferedAmount() { return ws.bufferedAmount; }, binaryType: 'arraybuffer' as BinaryType, onmessage: null, onclose: null, onopen: null, send: (data: string | ArrayBuffer) => ws.send(data) }) as { -readonly [K in keyof Pipe]: Pipe[K] };
  const safe = pipe(), fast = pipe();
  const up = await new Promise<boolean>((done) => {
    const late = setTimeout(() => done(false), DIAL_MS);
    ws.onopen = () => { clearTimeout(late); done(true); };
    ws.onerror = () => { clearTimeout(late); done(false); };
  });
  if (!up) {
    ws.close();
    // A socket that fails says nothing of why.
    return await fetch(`/api/world?why${to ? `&world=${to}` : ''}`, { cache: 'no-store' }).then((r) => (r.status === 404 && to?.startsWith('own') ? 'gone' : r.status === 410 ? 'closed' : r.status !== 429 ? 'full' : r.headers.get('x-part') ? 'used' : 'spent'), () => 'full' as const);
  }
  const link = makeLink({ safe, fast, end: () => ws.close(), server: true });
  link.every = STATES_MS;
  ws.onmessage = ({ data }) => (typeof data === 'string' ? safe : fast).onmessage?.(new MessageEvent('message', { data }));
  ws.onclose = ({ code }) => { link.cut = code === ENDS.again; safe.readyState = fast.readyState = 'closed'; safe.onclose?.(new Event('close')); };
  return link;
}
