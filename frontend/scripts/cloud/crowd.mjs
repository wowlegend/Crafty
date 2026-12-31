#!/usr/bin/env node
/**
 * crowd.mjs: a world that leads itself (src/open/) with a crowd in it: how long the server thinks for each tick, what goes out, and
 * whether everybody sees the same. Every player is a whole copy of the game's own friend, walking and fighting.
 *   node scripts/cloud/crowd.mjs --players 16 --seconds 30              all in this process: the server's own work, and nothing else's
 *   node scripts/cloud/crowd.mjs --players 16 --at ws://127.0.0.1:8788  against a server that runs (npx wrangler dev --var OPEN_WORLDS:yes --var CROWD:yes)
 * With --check it fails unless everybody sees everybody, all hold the same cells and all make their ground from the server's seed (cloudflare.yml).
 */
import { bundleGame } from './bundle.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('players', 8)), SECONDS = Number(arg('seconds', 30)), AT = arg('at', null), HUDDLE = process.argv.includes('--huddle'), NIGHT = process.argv.includes('--night');
const dir = mkdtempSync(join(tmpdir(), 'crowd-'));
const load = async (entry) => { const file = join(dir, `${entry.replace(/\W/g, '_')}.mjs`); writeFileSync(file, await bundleGame(entry)); return (await import(file)).default; };
const [newWorld, newGuest] = await Promise.all([AT ? null : load('src/open/leader.ts'), load('src/open/guest.ts')]);
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
const out = { words: 0, wordBytes: 0, states: 0, stateBytes: 0 }, into = { words: 0, wordBytes: 0, states: 0, stateBytes: 0 };

/** Two pipes in one process, a turn apart, as a socket's are. */
function pair() {
  const end = () => ({ readyState: 'open', bufferedAmount: 0, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null });
  const [as, af, bs, bf] = [end(), end(), end(), end()];
  const wire = (from, to, count, kind) => { from.send = (data) => { count[kind] += 1; count[kind === 'words' ? 'wordBytes' : 'stateBytes'] += data.byteLength ?? data.length; setImmediate(() => to.onmessage?.({ data })); }; };
  wire(as, bs, out, 'words'); wire(bs, as, into, 'words'); wire(af, bf, out, 'states'); wire(bf, af, into, 'states');
  return [{ safe: as, fast: af }, { safe: bs, fast: bf }];
}
/** The same two over one socket: words are text, states are bytes. */
async function dial(url) {
  const ws = new WebSocket(url, { headers: { origin: AT.replace(/^ws/, 'http') } }); // a page says where it is from
  ws.binaryType = 'arraybuffer';
  const end = (count, kind) => ({ readyState: 'connecting', get bufferedAmount() { return ws.bufferedAmount; }, binaryType: 'arraybuffer', onmessage: null, onclose: null, onopen: null, send(data) { into[kind] += 1; into[count] += data.byteLength ?? data.length; ws.send(data); } });
  const safe = end('wordBytes', 'words'), fast = end('stateBytes', 'states');
  ws.onmessage = ({ data }) => { const s = typeof data === 'string'; out[s ? 'words' : 'states'] += 1; out[s ? 'wordBytes' : 'stateBytes'] += data.byteLength ?? data.length; (s ? safe : fast).onmessage?.({ data }); };
  await new Promise((done, no) => { ws.onopen = done; ws.onerror = () => no(new Error(`no socket at ${url}`)); });
  safe.readyState = fast.readyState = 'open';
  ws.onclose = () => { safe.readyState = fast.readyState = 'closed'; safe.onclose?.({}); };
  return { safe, fast };
}

let world = null, host = null;
if (!AT) { host = newWorld(); world = host.openWorld(null, 20260); }
const ticks = [];
let slowest = 0;
const timer = world && setInterval(() => { const t = performance.now(); world.tick(); const ms = performance.now() - t; ticks.push(ms); slowest = Math.max(slowest, ms); }, 50);
const guests = [];
for (let i = 0; i < N; i++) {
  const g = newGuest();
  let link;
  if (AT) link = g.makeLink({ ...(await dial(`${AT}/api/world`)), wired: () => true });
  else {
    const [a, b] = pair();
    link = g.makeLink(b);
    const theirs = host.makeLink(a);
    theirs.onMessage = (hello) => { theirs.onMessage = null; const no = world.refuses(hello); if (no) theirs.send({ t: 'no', why: no }); else world.join(theirs, { key: `crowd-${i}`, card: hello.card }); };
  }
  link.every = 100;
  const p = await g.enter(link, { name: [i % 20, (i * 7) % 20], colour: i % 8 }, `crowd-${String(i).padStart(12, '0')}`);
  const a = (i / N) * Math.PI * 2;
  Object.assign(p, { a, home: HUDDLE ? { x: Math.cos(a) * 50, z: Math.sin(a) * 50 } : { x: Math.cos(a) * (80 + (i % 4) * 90), z: Math.sin(a) * (80 + (i % 4) * 90) }, kills: 0, built: 0 });
  p.stand(p.home.x, p.home.z);
  guests.push(p);
}
if (NIGHT && host) host.nightfall?.();
console.log(`${N} in after ${Math.round(performance.now())} ms`);
const began = performance.now();
Object.assign(out, { words: 0, wordBytes: 0, states: 0, stateBytes: 0 }); Object.assign(into, { words: 0, wordBytes: 0, states: 0, stateBytes: 0 }); ticks.length = 0; slowest = 0;
const cpu = process.cpuUsage();
let n = 0;
while (performance.now() - began < SECONDS * 1000) {
  const t = (performance.now() - began) / 1000;
  n += 1;
  for (const [i, p] of guests.entries()) {
    const near = p.foes().map((e) => [Math.hypot(e.position.x - p.at.x, e.position.z - p.at.z), e]).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 30) { // go for it, and strike twice a second
      const [d, e] = near;
      if (d > 2) p.stand(p.at.x + ((e.position.x - p.at.x) / d) * 0.25, p.at.z + ((e.position.z - p.at.z) / d) * 0.25);
      if (d < 3 && n % 10 === i % 10) { p.swing(); p.strike(e.id, 25); }
    } else p.stand(p.home.x + Math.cos(t * 0.3 + p.a) * 14, p.home.z + Math.sin(t * 0.3 + p.a) * 14);
    if (n % 40 === (i * 3) % 40) { const x = Math.floor(p.at.x) + 2, z = Math.floor(p.at.z) + (p.built % 5), y = Math.round(p.land.top(x + 0.5, z + 0.5)); p.set(`${x}_${y}_${z}`, 3); p.built += 1; }
    p.tick();
  }
  await sleep(50);
}
clearInterval(timer);
const s = (performance.now() - began) / 1000, sorted = ticks.toSorted((a, b) => a - b), kb = (b) => (b / 1024 / s).toFixed(1);
if (ticks.length) console.log(`the server: ${(ticks.reduce((a, b) => a + b, 0) / ticks.length).toFixed(2)} ms a tick, ${sorted[Math.floor(sorted.length * 0.95)].toFixed(2)} at the 95th, ${slowest.toFixed(1)} at most, of 50; ${world.monsters()} monsters, ${world.size()} cells changed`);
console.log(`out to all: ${(out.states / s).toFixed(0)} states (${kb(out.stateBytes)} KB) and ${(out.words / s).toFixed(0)} words (${kb(out.wordBytes)} KB) a second; in: ${(into.states / s).toFixed(0)} and ${(into.words / s).toFixed(0)} (${kb(into.stateBytes + into.wordBytes)} KB)`);
for (let k = 0; k < 10; k++) { for (const p of guests) p.tick(); await sleep(50); } // what was built in the last moment is still on its way
const seen = guests.map((p) => p.friends().filter((f) => f.seen).length), blocks = guests.map((p) => p.S().worldBlocks.size);
const off = guests.flatMap((p) => p.friends().map((f) => { const q = guests.find((g) => g.id === f.id); return q && f.seen ? Math.hypot(f.x - q.at.x, f.z - q.at.z) : NaN; })).filter(Number.isFinite).sort((a, b) => a - b);
console.log(`each sees ${Math.min(...seen)} to ${Math.max(...seen)} others, ${off[Math.floor(off.length / 2)]?.toFixed(2)} m from where they are; monsters in sight ${Math.min(...guests.map((p) => p.mobs().length))} to ${Math.max(...guests.map((p) => p.mobs().length))}; cells ${Math.min(...blocks)} to ${Math.max(...blocks)}`);
console.log(`this process: ${((process.cpuUsage(cpu).user) / 1e6 / s * 100).toFixed(0)} % of a core, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
const apart = guests[0].apart();
console.log(`the ground: ${apart ?? 'the server\'s, wherever one looks'}`);
const same = !apart && Math.min(...seen) === N - 1 && Math.min(...blocks) === Math.max(...blocks) && (off[Math.floor(off.length / 2)] ?? 9) < 3;
if (process.argv.includes('--check') && !same) { console.error('the world is not the same for everybody'); process.exit(1); }
process.exit(0);
