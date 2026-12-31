// player.mjs: players with no screen in an open world that a server runs, for what tries it (rude.mjs, see-open.mjs).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleGame } from './bundle.mjs';

const file = join(mkdtempSync(join(tmpdir(), 'player-')), 'guest.mjs');
writeFileSync(file, await bundleGame('src/open/guest.ts'));
const { default: newGuest } = await import(file);
export const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** A socket at the door; `shut` is how long the server let it, ms, once it did not. */
export const socket = (AT, world = '') => new Promise((done, no) => {
  const ws = Object.assign(new WebSocket(`${AT.replace(/^http/, 'ws')}/api/world${world && `?world=${world}`}`, { headers: { origin: AT } }), { binaryType: 'arraybuffer', shut: 0 }), at = Date.now();
  const look = setInterval(() => { if (ws.readyState > 1) { ws.shut = Date.now() - at; clearInterval(look); } }, 50); // the server has said goodbye: the line itself may take longer
  ws.addEventListener('open', () => done(ws));
  ws.addEventListener('error', () => no(new Error(`no socket at ${AT}`)));
});
/** Player `n`, or whoever `who` is, at the door of `world` or of whichever has room, whose socket is open; `enter` lets them stand in the world. */
export async function player(AT, n, who = `player-${String(n).padStart(16, '0')}`, world = '') {
  const g = newGuest(), ws = await socket(AT, world);
  const end = () => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send: (data) => { if (ws.readyState === 1) ws.send(data); } });
  const safe = end(), fast = end();
  ws.addEventListener('message', ({ data }) => (typeof data === 'string' ? safe : fast).onmessage?.({ data }));
  ws.addEventListener('close', () => { safe.readyState = fast.readyState = 'closed'; safe.onclose?.({}); });
  return { ws, enter: () => g.enter(g.makeLink({ safe, fast, wired: () => true }), { name: [n, n], colour: n }, who) };
}
