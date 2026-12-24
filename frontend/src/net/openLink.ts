// openLink.ts: the way into a world open to strangers (cloud/world.ts): one WebSocket to the site's own server, and on it the two pipes
// a link has. A word is text and a state is bytes. No player's browser meets another's, so none sees an address.
import { makeLink } from './link.ts';
import type { Link, Pipe } from './link.ts';

const DIAL_MS = 10_000;
/** Ten states a second: each costs the world's day. */
const STATES_MS = 100;

/** Whether this site has open worlds and lets people in: it answers a plain question with "ask by a socket". */
export const openToAll = () => fetch('/api/world', { cache: 'no-store' }).then((r) => r.status === 426);

/** A link into whichever world has room, or null when none has. */
export async function openLink(): Promise<Link | null> {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/world`);
  ws.binaryType = 'arraybuffer';
  const pipe = () => ({ readyState: 'open' as RTCDataChannelState, get bufferedAmount() { return ws.bufferedAmount; }, binaryType: 'arraybuffer' as BinaryType, onmessage: null, onclose: null, onopen: null, send: (data: string | ArrayBuffer) => ws.send(data) }) as { -readonly [K in keyof Pipe]: Pipe[K] };
  const safe = pipe(), fast = pipe();
  const up = await new Promise<boolean>((done) => {
    const late = setTimeout(() => done(false), DIAL_MS);
    ws.onopen = () => { clearTimeout(late); done(true); };
    ws.onerror = () => { clearTimeout(late); done(false); };
  });
  if (!up) { ws.close(); return null; }
  const link = makeLink({ safe, fast, end: () => ws.close(), wired: () => ws.readyState === WebSocket.OPEN });
  link.every = STATES_MS;
  ws.onmessage = ({ data }) => (typeof data === 'string' ? safe : fast).onmessage?.(new MessageEvent('message', { data }));
  ws.onclose = () => { safe.readyState = fast.readyState = 'closed'; safe.onclose?.(new Event('close')); };
  return link;
}
