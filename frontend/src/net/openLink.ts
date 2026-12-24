// openLink.ts: the way into a world open to strangers (cloud/world.ts): one WebSocket to the site's own server, and on it the two pipes
// a link has. A word is text and a state is bytes. No player's browser meets another's, so none sees an address.
import { ENDS } from '../../api/_coop/relayEnds.js';
import { makeLink } from './link.ts';
import type { Link, Pipe } from './link.ts';

const DIAL_MS = 10_000;
/** Ten states a second: each costs the world's day. */
const STATES_MS = 100;
/** The open world this browser was last in; and the one where what its player built stands, which goes with their hero (game/worldCode.ts HABITS). */
const WORLD_KEY = 'crafty.openWorld', HOME_KEY = 'crafty.openHome', NAME = /^open-\d{1,4}$/;

/** Whether this site has open worlds: it answers a plain question with "ask by a socket", or that they are closed for today. */
export const openToAll = () => fetch('/api/world', { cache: 'no-store' }).then((r) => r.status === 426 || r.status === 429);
const kept = (key: string) => { try { const name = localStorage.getItem(key) ?? ''; return NAME.test(name) ? name : ''; } catch { return ''; } };
/** They are in world `name`, where something of theirs stands, or nothing. Whether that is another than the one where they built, which had no room. */
export function rememberWorld(name: string, mine: boolean): boolean {
  if (!NAME.test(name)) return false;
  const home = kept(HOME_KEY);
  try {
    localStorage.setItem(WORLD_KEY, name);
    if (mine && !home) localStorage.setItem(HOME_KEY, name); else if (!mine && home === name) localStorage.removeItem(HOME_KEY); // it is gone
  } catch { /* the fullest, next time */ }
  return !!home && home !== name;
}
/** They built something in `name`: the first world where they did is the one they are asked back to. */
export function rememberBuilt(name: string) { try { if (NAME.test(name) && !kept(HOME_KEY)) localStorage.setItem(HOME_KEY, name); } catch { /* the last one, next time */ } }
const lastWorld = () => { const name = kept(HOME_KEY) || kept(WORLD_KEY); return name && `?world=${name}`; };

/** A link into the world they were last in, or whichever has room; or why there is none. `not`: worlds that just would not have them. */
export async function openLink(not: readonly string[] = []): Promise<Link | 'full' | 'spent'> {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/world${not.length ? `?not=${not.join()}` : lastWorld()}`);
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
    return await fetch('/api/world?why', { cache: 'no-store' }).then((r) => r.status === 429, () => false) ? 'spent' : 'full';
  }
  const link = makeLink({ safe, fast, end: () => ws.close(), server: true });
  link.every = STATES_MS;
  ws.onmessage = ({ data }) => (typeof data === 'string' ? safe : fast).onmessage?.(new MessageEvent('message', { data }));
  ws.onclose = ({ code }) => { link.cut = code === ENDS.again; safe.readyState = fast.readyState = 'closed'; safe.onclose?.(new Event('close')); };
  return link;
}
