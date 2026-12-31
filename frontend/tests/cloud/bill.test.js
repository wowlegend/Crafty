// What the server costs, counted twice: by its own purses (cloud/budget.ts), and here, from every row, request, word and tick there was.
// A crowd of machines does its worst from hundreds of addresses, and the day still costs no more than it may.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site, who } from '../_support/cloudSite.js';
import { device } from '../../scripts/cloud/passkey.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

const real = { fetch: globalThis.fetch, pair: globalThis.WebSocketPair, socket: globalThis.WebSocket };
let s, B;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 1), toFake: ['Date', 'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] }); vi.resetModules(); s = await site(); B = await import('../../cloud/budget.ts'); globalThis.cloudGame.ticks = 0; });
afterEach(() => { vi.useRealTimers(); globalThis.fetch = real.fetch; globalThis.WebSocketPair = real.pair; globalThis.WebSocket = real.socket; });
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);
/** What it all came to, dollars, by the price list and nobody's word: a world that is awake ticks twenty times a second. */
const truth = (ms = globalThis.cloudGame.ticks * 50) => B.cost({ rows: s.bill.rows, reads: s.bill.reads, asks: s.bill.requests, words: s.bill.words, ms });
const counted = () => Object.values(s.used().usd).reduce((a, b) => a + b, 0);
const hall = () => s.env.HALLS.objects.get('open').ctx.storage.kv;

it('an ordinary evening is counted in full, and costs cents', async () => {
  const all = [];
  for (let i = 0; i < 40; i++) all.push(await s.come(`198.51.100.${i}`, who(i)));
  for (let t = 0; t < 1200; t++) { // twenty minutes: ten states and two words a second each, and people who come and go
    await pass(1000);
    for (const p of all) if (p.ws?.open) { p.echo(); for (let i = 0; i < 12; i++) p.say(i ? new ArrayBuffer(60) : '.{"t":"x"}'); }
    if (t % 60 === 0) { const i = (t / 60) % 40; all[i].leave(); await pass(1000); all[i] = await s.come(`198.51.100.${i}`, who(i), { world: all[i].world }); }
  }
  await pass(61_000);
  expect(counted()).toBeGreaterThan(truth());
  const anHourEach = truth() / 40 * 3;
  console.info(`an hour of one player costs ${(anHourEach * 100).toFixed(3)} cents; the worlds' day is ${Math.round(B.DAY_USD.worlds / (counted() / 40 * 3))} hours of play`);
  expect(anHourEach).toBeLessThan(0.001);
}, 60_000);

it('one address cannot take the day from everybody', async () => {
  let n = 0;
  const all = [];
  for (let t = 0; t < 1200; t++) { // twenty minutes: as many sockets as it is given, each as loud as a socket may be
    await pass(1000);
    if (t % 3 === 0) { const c = await s.come('203.0.113.7', who(n = (n + 1) % 12)); if (c.ws) all.push(c); }
    for (const c of all) if (c.ws.open) { c.echo(); for (let i = 0; i < 58 && c.ws.open; i++) c.say(new ArrayBuffer(60)); }
    if (t % 60 === 0) for (const c of all.splice(0)) if (c.ws.open) all.push(c);
  }
  const used = s.used(), [[house, usd]] = Object.entries(used.houses);
  expect(Object.keys(used.houses).length).toBe(1);
  expect(usd, 'all of it is theirs').toBeGreaterThan(used.usd.worlds * 0.95);
  s.env.HALLS.objects.get('open').ctx.storage.db.prepare('UPDATE houses SET usd = ? WHERE house = ?').run(B.HOUSE_USD.worlds, house); // some hours later
  await pass(61_000);
  for (const c of all) if (c.ws.open) c.echo();
  await pass(61_000);
  expect(all.filter((c) => c.ws.open).length).toBe(0);
  expect((await s.come('203.0.113.7', who(1))).status).toBe(429);
  expect((await s.come('198.51.100.1', who(100))).status).toBe(101);
}, 60_000);

it('a crowded world that somebody wakes again and again is paid for by them, and looks at itself once', async () => {
  const first = await s.come('198.51.100.1', who(1));
  await pass(1000);
  first.leave();
  await pass(1000);
  const { db } = s.env.WORLDS.objects.get('open-1').ctx.storage, now = Date.now();
  db.exec('BEGIN');
  const person = db.prepare('INSERT INTO people (id, key, seen, played) VALUES (?, ?, ?, 3600000)'), cell = db.prepare('INSERT INTO cells VALUES (?, ?, ?, 3, ?, ?)'), chest = db.prepare('INSERT INTO chests VALUES (?, ?, ?)');
  for (let i = 10; i < 25; i++) person.run(i, who(i), now);
  for (let x = 0, n = 0; x < 240; x++) for (let z = 0; z < 200; z++, n++) { cell.run(x + 60, 40, z + 60, 10 + (n % 15), now); if (n % 160 === 0) chest.run(`${x + 60}_40_${z + 60}`, 10 + (n % 15), '{"inventory":{}}'); }
  db.exec('COMMIT');
  await pass(86_400_000); // the once a day is due
  const reads = s.bill.reads, before = s.used().usd.worlds ?? 0, was = truth();
  for (let i = 0; i < 20; i++) { const c = await s.come('203.0.113.7', who(2), { world: 'open-1' }); await pass(1500); c.leave?.(); await pass(1500); }
  expect((s.bill.reads - reads) / 20, 'rows read a wake').toBeLessThan(48_000 * 1.6);
  expect((s.used().usd.worlds ?? 0) - before).toBeGreaterThan(truth() - was);
  expect(s.used().houses[Object.keys(s.used().houses)[0]]).toBeGreaterThan(20 * 48_000 * B.PRICE.reads);
}, 60_000);

/** A socket of the relay's, which talks to it as an event target. */
class Line extends EventTarget {
  readyState = 1; sent = [];
  accept() {} send(d) { this.sent.push(d); }
  close(code) { if (this.readyState > 1) return; this.readyState = 3; this.dispatchEvent(Object.assign(new Event('close'), { code })); }
  hear(data) { this.dispatchEvent(Object.assign(new Event('message'), { data })); }
}
const coop = async (op, args, address) => (await s.ask('/api/coop', { method: 'POST', body: JSON.stringify({ op, ...args }) }, address)).json();

it('one knock that was let in carries one pair, not the whole day', async () => {
  vi.useRealTimers();
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Line(); } };
  globalThis.WebSocket = { OPEN: 1 };
  const { code, secret } = await coop('open', {}, '198.51.100.1'), { ticket } = await coop('knock', { code, name: { first: 0, second: 0, colour: 0 }, offer: 'v=0\r\n' }, '198.51.100.2');
  await coop('answer', { code, secret, slot: ticket.slot, id: ticket.id, sdp: 'v=0\r\n' }, '198.51.100.1');
  const dial = async (to, side, n) => { const { webSocket: ws } = await s.ask(`/api/relay?to=${to}`, { headers: { upgrade: 'websocket' } }, `203.0.113.${n}`); ws.hear(JSON.stringify({ code, id: ticket.id, side })); await new Promise((d) => setTimeout(d, 5)); return ws; };
  const meet = async (to, n) => { const a = await dial(to, 'host', n), b = await dial(to, 'friend', n); const met = a.sent.includes('!ready') && b.sent.includes('!ready'); a.close(4000); b.close(4000); return met; };
  const sum = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${ticket.id}`))).toString('base64url');
  expect(await meet(sum, 200)).toBe(true);
  for (let i = 0; i < 10; i++) expect(await meet(String(i).padStart(43, 'x'), i)).toBe(false);
});

/** Two friends whose relay is open, and what each may say to it. */
async function friends(n) {
  const Pair = globalThis.WebSocketPair, host = `172.16.${n}.1`, guest = `172.16.${n}.2`;
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Line(); } };
  try {
    const { code, secret } = await coop('open', {}, host), { ticket } = await coop('knock', { code, name: { first: 0, second: 0, colour: 0 }, offer: 'v=0\r\n' }, guest);
    await coop('answer', { code, secret, slot: ticket.slot, id: ticket.id, sdp: 'v=0\r\n' }, host);
    const to = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${ticket.id}`))).toString('base64url'), line = [];
    for (const side of ['host', 'friend']) { const { webSocket: ws } = await s.ask(`/api/relay?to=${to}`, { headers: { upgrade: 'websocket' } }, guest); ws.hear(JSON.stringify({ code, id: ticket.id, side })); line.push(ws); await new Promise((d) => setImmediate(d)); await pass(5); await new Promise((d) => setImmediate(d)); }
    return line;
  } finally { globalThis.WebSocketPair = Pair; }
}

it('hundreds of machines, each doing its worst at every door, cost no more than a day may', async () => {
  s.env.VILLAGES = 'yes';
  // A three hundredth of the real day, for a day like that has millions of steps.
  for (const k of Object.keys(B.DAY_USD)) { B.DAY_USD[k] /= 300; B.HOUSE_USD[k] /= k === 'agents' ? 1 : 300; } // few agents do here what many would
  const most = Object.values(B.DAY_USD).reduce((a, b) => a + b, 0);
  let address = '', ms = 0;
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, { ...init, headers: { ...init.headers } }, address);
  globalThis.WebSocket = { OPEN: 1 };
  const pages = [], heroes = [], keys = [], pairs = [], big = `CRAFTY1.${'\u{1F600}'.repeat(350_000)}`, Pair = globalThis.WebSocketPair;
  const spend = () => truth(0) + ms * B.PRICE.ms;
  const wave = async (t) => {
    await pass(1000);
    ms += s.awake() * 1000;
    if (t % 20 === 19) await s.elsewhere();
    if (t % 30 === 0) { const line = await friends(t % 250).catch(() => []); if (line.length === 2) pairs.push(line); }
    for (const line of pairs) if (line[0].readyState === 1) { ms += 1000; for (const ws of line) for (let i = 0; i < 590; i++) { ws.hear('1,0,x'); s.bill.words += 1; } }
    for (let k = 0; k < 6; k++) { // six new addresses a second; a third of them only sit there
      address = `10.${t >> 8}.${t & 255}.${k}`;
      const c = await s.come(address, k % 3 ? who(t * 10 + k) : null);
      if (c.ws) pages.push(c);
      const v = await s.come(`11.${t >> 8}.${t & 255}.${k}`, k % 3 ? who(t * 10 + k) : null, { world: 'own' }); // and as many start a village
      if (v.ws) pages.push(v);
      await Promise.all([1, 2, 3].map(() => s.ask('/api/coop', { method: 'POST', body: JSON.stringify({ op: 'open' }) }, address)));
      await coop('poll', { code: `ABC${t % 90}${k}`, secret: 'x'.repeat(32) }, address).catch(() => {});
      globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Line(); } };
      ms += (await s.ask(`/api/relay?to=${String(t * 10 + k).padStart(43, 'x')}`, { headers: { upgrade: 'websocket' } }, address)).status === 101 ? 12_000 : 0; // it waits so long for a second one
      globalThis.WebSocketPair = Pair;
      if (k < 2) {
        const d = device(s.AT);
        if ((await d.make().catch(() => ({}))).status === 200) {
          heroes.push(d);
          const { key } = await d.say('agent', { make: true, card: {} });
          if (key) keys.push(key);
          await d.say('save', { from: 0, body: big });
        }
      }
      if (heroes.length) await heroes[(t * 6 + k) % heroes.length].say(['code', 'written', 'agent', 'load'][k % 4], { make: k % 2 === 0 });
      await s.ask('/api/hero', { method: 'POST', body: '{"op":"make"}' }, address);
    }
    for (const key of keys) await Promise.all([1, 2, 3, 4].map((id) => { const body = JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'look' } }); return s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': String(body.length) }, body }, address); }));
    for (const p of pages) if (p.ws.open) { p.echo(); for (let i = 0; i < 58 && p.ws.open; i++) p.say(new ArrayBuffer(60)); }
  };
  for (let t = 0; t < 120; t++) await wave(t);
  await pass(61_000);
  const at = Object.fromEntries(Object.keys(B.DAY_USD).map((k) => [k, s.used().usd[k] >= B.DAY_USD[k]]));
  const bytes = [...s.env.HEROES.objects.values()].reduce((n, o) => { try { return n + o.ctx.storage.db.prepare('SELECT sum(length(CAST(body AS BLOB))) AS n FROM saves').get().n; } catch { return n; } }, 0);
  const cost = spend() + bytes * B.PRICE.bytes;
  console.info(`of ${most.toFixed(4)} dollars: ${cost.toFixed(4)} were spent, ${counted().toFixed(4)} counted, by purse ${JSON.stringify(s.used().usd)}; ${heroes.length} heroes, ${Math.round(bytes / 1e6)} MB, ${keys.length} agents, ${pairs.length} pairs, ${s.bill.web} requests to the site`);
  expect(at, 'every purse is empty').toEqual({ worlds: true, agents: true, heroes: true, friends: true, villages: true });
  expect(hall().get('blocks') * B.BLOCK, 'room that was counted').toBeGreaterThan(bytes);
  // A world tells the hall once a minute, so the last minute of each that was awake may come on top: four cents, however long the day.
  const aMinute = (s.worlds().size + (hall().get('up') ?? []).length) * 32 * 60 * 60 * B.PRICE.words;
  expect(B.MOST_WORLDS * 32 * 60 * 60 * B.PRICE.words).toBeLessThan(0.04);
  expect(cost).toBeLessThan(counted());
  expect(cost).toBeLessThan(most + aMinute + 5 * 1.4e6 * B.PRICE.bytes); // and what was let in just before a purse was empty
  // And from then on nothing but the asking itself.
  const then = spend();
  for (let t = 120; t < 150; t++) await wave(t);
  expect((spend() - then) / then, 'a quarter as much again').toBeLessThan(0.05);
  expect(pages.filter((p) => p.ws.open).length).toBe(0);
}, 120_000);

it('a month ends too', () => {
  let used;
  let now = Date.UTC(2027, 0, 1, 12);
  for (let day = 0; day < 31; day++) { for (const k of Object.keys(B.DAY_USD)) if (!B.spent(used, k, now)) used = B.count(used, k, B.DAY_USD[k], now); now += 86_400_000; }
  const total = Object.values(B.today(used, now - 86_400_000).past).reduce((a, b) => a + b, 0);
  expect([total <= B.MONTH_USD + 8, B.spent(used, 'worlds', now - 86_400_000), B.spent(used, 'worlds', now)]).toEqual([true, true, false]);
  expect(new Date(B.fullAgain(used, now - 86_400_000)).toISOString()).toBe('2027-02-01T00:00:00.000Z');
});

it('strangers who play a month away leave friends and kept heroes theirs', () => {
  let used, now = Date.UTC(2027, 0, 1, 12);
  for (let day = 0; day < 31; day++) { for (const k of ['worlds', 'agents']) if (!B.spent(used, k, now)) used = B.count(used, k, B.DAY_USD[k], now); now += 86_400_000; }
  now -= 86_400_000;
  expect(['worlds', 'agents', 'friends', 'heroes'].map((k) => B.spent(used, k, now))).toEqual([true, true, false, false]);
  for (const k of ['friends', 'heroes']) used = B.count(used, k, 0.9, now - 1);
  expect(['worlds', 'friends', 'heroes'].map((k) => B.spent(used, k, now))).toEqual([true, false, false]);
  for (let day = 0; day < 20; day++) { if (!B.spent(used, 'heroes', now)) used = B.count(used, 'heroes', 1.5, now); now += 86_400_000 / 24; }
  expect(['heroes', 'friends'].map((k) => B.spent(used, k, now)), 'and heroes leave friends theirs').toEqual([true, false]);
});

it('agents take what people leave of a month, and never bring forward the day their worlds shut', () => {
  const month = (people, wants) => {
    let used, now = Date.UTC(2027, 0, 1), open = 0, agents = 0;
    for (let hour = 0; hour < 31 * 24; hour++, now += 3_600_000) {
      if (!B.spent(used, 'worlds', now)) { used = B.count(used, 'worlds', people / 24, now); open += 1; }
      if (!B.spent(used, 'agents', now)) { used = B.count(used, 'agents', wants / 24, now); agents += wants / 24; }
    }
    return { open, agents };
  };
  for (const people of [0, 0.3, 0.6, 0.8]) expect(month(people, 1).open, `people at ${people} dollars a day`).toBe(31 * 24);
  for (const people of [1, 2, 4]) expect(month(people, 0).open - month(people, 1).open, `people at ${people} dollars a day, hours lost`).toBeLessThan(8);
  expect(month(0.3, 1).agents).toBeGreaterThan(7);
  expect(month(0.3, 1).agents).toBeLessThan(8.1);
  expect(month(2, 1).agents).toBeLessThan(0.3);
});
