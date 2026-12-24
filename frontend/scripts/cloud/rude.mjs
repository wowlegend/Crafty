#!/usr/bin/env node
/**
 * rude.mjs: an open world and those who do not behave, against a server that runs (npx wrangler dev --var OPEN_WORLDS:yes --var CROWD:yes).
 *   node scripts/cloud/rude.mjs --at http://localhost:8788
 * Somebody comes in as the last one leaves; a hello has no card; a socket says nothing; a word has no end; a state is not one. Those
 * who play go on, and what they built is there for whoever comes next.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleGame } from './bundle.mjs';

const i = process.argv.indexOf('--at'), AT = i > 0 ? process.argv[i + 1] : 'http://localhost:8788';
const file = join(mkdtempSync(join(tmpdir(), 'rude-')), 'guest.mjs');
writeFileSync(file, await bundleGame('src/open/guest.ts'));
const { default: newGuest } = await import(file);
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** A socket at the door; `shut` is how long the server let it, ms, once it did not. */
const socket = () => new Promise((done, no) => {
  const ws = Object.assign(new WebSocket(`${AT.replace(/^http/, 'ws')}/api/world`, { headers: { origin: AT } }), { binaryType: 'arraybuffer', shut: 0 }), at = Date.now();
  const look = setInterval(() => { if (ws.readyState > 1) { ws.shut = Date.now() - at; clearInterval(look); } }, 50); // the server has said goodbye: the line itself may take longer
  ws.addEventListener('open', () => done(ws));
  ws.addEventListener('error', () => no(new Error(`no socket at ${AT}`)));
});
async function player(n) {
  const g = newGuest(), ws = await socket();
  const end = () => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send: (data) => { if (ws.readyState === 1) ws.send(data); } });
  const safe = end(), fast = end();
  ws.addEventListener('message', ({ data }) => (typeof data === 'string' ? safe : fast).onmessage?.({ data }));
  ws.addEventListener('close', () => { safe.readyState = fast.readyState = 'closed'; safe.onclose?.({}); });
  return { ws, enter: () => g.enter(g.makeLink({ safe, fast, wired: () => true }), { name: [n, n], colour: n }, `rude-${String(n).padStart(16, '0')}`) };
}
const said = [];
const expect = (what, ok) => { said.push(ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}`); };

const first = await player(1);
await first.enter();
const next = await player(2);
first.ws.close();
await sleep(300);
const ann = await next.enter();
ann.stand(120, 40);
const turn = async (who, n) => { for (let k = 0; k < n; k++) { for (const p of who) p.tick(); await sleep(50); } };
await turn([ann], 10);
const cell = `122_${Math.floor(ann.land.top(122, 41)) + 1}_41`;
ann.set(cell, 3);
await turn([ann], 10);
const bob = await (await player(3)).enter();
bob.stand(121, 44);
await turn([ann, bob], 20);
expect('who came in as the last one left is in the world that others come to', bob.friends().some((f) => f.seen) && bob.S().worldBlocks.get(cell) === 3);

const noCard = await socket(), silent = await socket(), long = await socket(), garbage = await socket(), fast = await socket();
noCard.send(`.${JSON.stringify({ t: 'hello', v: 5, g: 'x', who: 'x'.repeat(20) })}`);
garbage.send('.{"t":"hello","v":5,"g":{},"who":[],"card":{"name":null}}');
for (let k = 0; k < 10; k++) long.send(`+${'x'.repeat(12_000)}`);
fast.send(new ArrayBuffer(4000));
await turn([ann, bob], 240);
expect('a hello with no card is refused', noCard.shut > 0 && noCard.shut < 3000);
expect('so is one that makes no sense', garbage.shut > 0 && garbage.shut < 3000);
expect('a word with no end is cut off', long.shut > 0 && long.shut < 3000);
expect('a state that is too long, too', fast.shut > 0 && fast.shut < 3000);
expect('who says nothing does not stay', silent.shut > 9000 && silent.shut < 12_500);
bob.set(cell, 0);
await turn([ann, bob], 10);
expect('what somebody built stands, whoever strikes it', ann.S().worldBlocks.get(cell) === 3 && bob.S().worldBlocks.get(cell) === 3);
expect('and those who play go on', bob.friends().some((f) => f.seen) && ann.friends().some((f) => f.seen));
process.exit(said.every(Boolean) ? 0 : 1);
