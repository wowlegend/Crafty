// One household, or one that is slow, unlucky or silent, against the server's purses and what it keeps (cloud/budget.ts, purse.ts, hall.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site, who } from '../_support/cloudSite.js';
import { device } from '../../scripts/cloud/passkey.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

const real = { fetch: globalThis.fetch, pair: globalThis.WebSocketPair, socket: globalThis.WebSocket }, DAY = 86_400_000;
let s, B;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 1), toFake: ['Date', 'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] }); vi.resetModules(); s = await site(); B = await import('../../cloud/budget.ts'); globalThis.cloudGame.ticks = 0; for (const k of ['warn', 'error']) vi.spyOn(console, k).mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); globalThis.fetch = real.fetch; globalThis.WebSocketPair = real.pair; globalThis.WebSocket = real.socket; });
const pass = (ms) => vi.advanceTimersByTimeAsync(ms), usd = () => s.used()?.usd ?? {}, hall = () => s.env.HALLS.objects.get('open');
const post = (path, body, address) => s.ask(path, { method: 'POST', body: JSON.stringify(body) }, address);
const phone = () => { globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init); return device(s.AT); };

/** An address in the `n`th part of one net, each part as large as a home has. */
const part = (n, k = 0) => `2001:db8:1:${(n * 256 + k).toString(16)}::1`;
it('a home with thousands of nets of the newer internet is one home', async () => {
  const all = [];
  for (let n = 0; n < 30; n++) { const c = await s.come(`2001:db8:1:${(0x1100 + n).toString(16)}::1`, who(n)); if (c.ws) all.push(c); await pass(500); for (const p of all) if (p.ws.open) p.echo(); }
  expect(all.filter((c) => c.ws.open).length).toBe(B.A_HOUSE_IN_ALL);
  expect((await s.come('198.51.100.1', who(99))).status).toBe(101);
});

it('what makes no sense costs nothing, and one address closes nothing for others', async () => {
  for (let i = 0; i < 400; i++) await Promise.all([post('/api/hero', { op: 'make' }, '203.0.113.7'), post('/api/coop', { op: 'renew', code: 'ZZZ', secret: 'x' }, '203.0.113.7'), s.ask('/api/agent', {}, '203.0.113.7')]);
  expect(usd()).toEqual({ friends: expect.closeTo(B.SHARE_USD, 4) });
  // The most one may take of what does cost: its part, and the next is still served, by a server that remembers nothing too.
  const { pay } = await import('../../cloud/purse.ts');
  for (const purse of ['heroes', 'friends', 'agents']) {
    let n = 0;
    while (n < 2e4 && await pay(s.env, purse, 1e-4, 'loud')) n++;
    expect(n * 1e-4, purse).toBeLessThan(B.HOUSE_USD[purse] + 2e-4);
    expect(await pay(s.env, purse, 1e-4, 'quiet')).toBe(true);
  }
  vi.resetModules();
  const again = await import('../../cloud/purse.ts');
  expect([await again.pay(s.env, 'friends', 1e-4, 'quiet'), usd().friends < 0.2]).toEqual([true, true]);
});

it('phones of strangers that share a net each have a seat, and pay together', async () => {
  const all = [];
  for (let n = 0; n < 40; n++) { all.push(await s.come(part(n), who(n))); await pass(200); }
  await pass(1000);
  expect(all.every((c) => c.ws?.open)).toBe(true);
  await pass(61_000);
  expect(Object.keys(s.used().houses).length).toBe(1);
});

it('one net cannot take the seats, the new names and the ground of everybody by calling from all its parts', async () => {
  const seen = new Set(), ground = new Set(); let names = 0;
  for (let n = 0; n < 740; n++) { const { world } = await s.come(part(Math.floor(n / 8), n % 8)); if (world) seen.add(world); }
  expect(seen.size).toBeLessThan(5);
  await pass(20_000);
  for (let n = 0; n < 80; n++) {
    const c = await s.come(part(n), who(n), { world: 'open-1' }); await pass(700);
    if (!c.ws?.open) continue;
    names += 1; for (const h of globalThis.cloudGame.last.here.values()) ground.add(h.home);
    c.leave();
  }
  expect([names, ground.size]).toEqual([48, 1]);
  expect((await s.come('198.51.100.1', who(99), { world: 'open-1' })).status).toBe(101);
});

it('three who call from parts of one net put nobody out, and three from three nets do', async () => {
  for (const [from, stays] of [[part, true], [(n) => `198.51.100.${n}`, false]]) {
    vi.resetModules(); s = await site();
    const them = []; for (let i = 0; i < 3; i++) { them.push(await s.come(from(i), who(i))); await pass(300); }
    const all = [...them, await s.come('203.0.113.7', who(9))];
    for (let t = 0; t < 310; t++) { await pass(1000); for (const c of all) c.echo(); }
    const w = globalThis.cloudGame.last, keys = [...w.here.values()].map((h) => h.key);
    for (const k of keys.slice(0, 3)) w.report(k, keys[3]);
    await pass(3000);
    expect(all[3].ws.open).toBe(stays);
  }
});

it('who goes on talking after the goodbye is counted, cut off, and out for the day', async () => {
  const good = await s.come('198.51.100.1', who(1)), bad = await s.come('203.0.113.7', who(2));
  await pass(500);
  bad.ws.close(); bad.o.webSocketClose(bad.ws); // our own goodbye, which it does not answer
  await pass(500);
  for (let i = 0; i < 2000; i++) bad.say(new ArrayBuffer(9));
  await pass(1000);
  expect(good.ws.open, 'a few words more put out nobody who plays').toBe(true);
  for (let i = 0; i < 18_100; i++) bad.say(new ArrayBuffer(9));
  await pass(1000);
  expect(s.env.WORLDS.objects.has('open-1'), 'the object is ended').toBe(false);
  expect(usd().worlds).toBeGreaterThan(B.cost({ words: 500 }));
  expect((await s.come('203.0.113.7', who(2))).status).toBe(429);
  const back = await s.come('198.51.100.1', who(1), { world: good.world });
  expect([good.ws.open, back.status, back.world]).toEqual([false, 101, 'open-1']);
});

/** Cloudflare puts an object away that holds nothing in memory; the next word on one of its lines makes a new one, with the same storage. */
async function sleeps(name) { const { World } = await import('../../cloud/world.ts'), { ctx } = s.env.WORLDS.objects.get(name), o = Object.assign(new World(ctx, s.env), { ctx }); ctx.storage.owner = o; s.env.WORLDS.objects.set(name, o); }
it('a line held after its goodbye that only wakes a world now and then is paid for by who holds it, and is cut soon too', async () => {
  let wakes = 0; const held = await s.come('203.0.113.7'), theirs = () => Object.values(s.used().houses)[0], up = () => s.env.WORLDS.objects.has('open-1');
  await pass(16_000);
  const was = usd().worlds, owed = theirs();
  for (; wakes < 40 && up(); wakes++) {
    if (wakes === 5) expect((theirs() - owed) / (usd().worlds - was), 'their part of what it cost').toBeGreaterThan(0.5);
    await sleeps('open-1');
    s.env.WORLDS.objects.get('open-1').webSocketMessage(held.ws, 'x');
    await pass(12_000);
  }
  expect(wakes).toBeLessThan(12);
  expect((await s.come('203.0.113.7')).status).toBe(429);
});

it('a held line ends with the first word once the day is spent or its household had its part, unless others play', async () => {
  for (const spend of [() => hall().ctx.storage.kv.put('used', { ...hall().ctx.storage.kv.get('used'), usd: { worlds: 9 } }), () => hall().ctx.storage.db.exec('UPDATE houses SET usd = 1')]) {
    vi.resetModules(); s = await site();
    const held = await s.come('203.0.113.7'); await pass(16_000);
    spend();
    held.say('x'); await pass(1500);
    expect(s.env.WORLDS.objects.has('open-1')).toBe(false);
  }
  const held = await s.come('203.0.113.9'), ann = await s.come('198.51.100.1', who(1));
  await pass(9000); ann.echo(); await pass(3000);
  hall().ctx.storage.db.prepare('UPDATE houses SET usd = 1 WHERE house = ?').run(held.ws.deserializeAttachment().payer);
  for (let t = 0; t < 130; t++) { held.say('x'); ann.echo(); await pass(1000); }
  expect(ann.ws.open, 'nobody is thrown out for a few words').toBe(true);
});

it('whoever is there when a line is cut is told to come again, and stands where they stood', async () => {
  const ann = await s.come('198.51.100.1', who(1)), bad = await s.come('203.0.113.7'), kept = db(), w = globalThis.cloudGame.last;
  w.places = () => [...w.here.values()].map((h) => ({ key: h.key, x: 77, y: 2, z: 3, looks: 0 }));
  for (let t = 0; t < 40; t++) { await pass(1000); ann.echo(); }
  for (let i = 0; i < 20_010; i++) bad.say('x');
  await pass(100);
  expect([ann.ws.why, kept.prepare('SELECT x, played FROM people').get()]).toEqual([4001, { x: 77, played: 40_000 }]);
});

it('a world with more lines than it can hold puts out who pays for most of them', async () => {
  const bad = await s.come('203.0.113.7', who(1)), { sockets } = s.env.WORLDS.objects.get('open-1').ctx;
  await pass(1000);
  for (let i = 0; i < 1000; i++) sockets.push({ open: true, close() {}, deserializeAttachment: () => bad.ws.deserializeAttachment() });
  await s.come('198.51.100.1', who(2)).catch(() => {}); await pass(100);
  expect([(await s.come('203.0.113.7', who(1))).status, (await s.come('198.51.100.1', who(2))).status]).toEqual([429, 101]);
});

it('a purse is asked once, however many want of it at the same time, and a server that has just started takes little', async () => {
  s.bill.latency = 20;
  const { pay } = await import('../../cloud/purse.ts'), all = Array.from({ length: 200 }, (_, i) => pay(s.env, 'friends', 3e-7, `home-${i}`));
  await pass(200);
  expect((await Promise.all(all)).every(Boolean)).toBe(true);
  expect(usd().friends).toBeLessThan(B.SHARE_USD * 1.1);
  s.bill.latency = 0;
  for (let i = 0; i < 500; i++) { vi.resetModules(); await (await import('../../cloud/purse.ts')).pay(s.env, 'friends', 3e-7); }
  expect(usd().friends).toBeLessThan(B.DAY_USD.friends / 5);
}, 30_000);

it('sockets that say nothing are paid for while they keep a world up', async () => {
  const before = s.bill.rows; let ms = 0;
  for (let i = 0; i < 60; i++) { if (i % 6 === 0) await s.come(`203.0.113.${i}`); await pass(1000); ms += s.awake() * 1000; }
  await pass(15_000);
  expect(ms).toBeGreaterThan(50_000);
  expect(globalThis.cloudGame.ticks).toBe(0);
  expect(usd().worlds).toBeGreaterThan(B.cost({ ms, rows: s.bill.rows - before }));
});

it('what the hall did not hear it hears later, and a world nobody counts for long closes', async () => {
  const c = await s.come('198.51.100.1', who(1)), heard = hall().heard.bind(hall());
  await pass(500);
  const was = usd().worlds, theirs = () => Object.values(s.used().houses)[0], owed = theirs();
  hall().heard = async () => { throw new Error('overloaded'); };
  for (let t = 0; t < 300; t++) { await pass(1000); c.echo(); }
  hall().heard = heard;
  await pass(61_000);
  expect(usd().worlds - was).toBeGreaterThan(B.cost({ ms: 360_000 }));
  expect((theirs() - owed) / (usd().worlds - was), 'their household is billed once for it').toBeCloseTo(1, 1);
  hall().heard = async () => { throw new Error('overloaded'); };
  for (let t = 0; t < 700; t++) { await pass(1000); if (c.ws.open) c.echo(); }
  expect([c.ws.open, s.running()]).toEqual([false, 0]);
});

it('who sits still does not pay for what others build', async () => {
  const ann = await s.come('198.51.100.1', who(1)); await pass(500);
  const bob = await s.come('203.0.113.7', who(2)); await pass(500);
  const w = globalThis.cloudGame.last, id = [...w.here.values()][1].key;
  for (let t = 0; t < 120; t++) { await pass(1000); ann.echo(); bob.echo(); for (let k = 0; k < 20; k++) { const c = `${200 + (t * 20 + k) % 40}_${40 + Math.floor(t / 2)}_200`; w.blocks.set(c, 3); w.rules.dug(id, [[c, 3]]); } }
  await pass(61_000);
  const [quiet, busy] = Object.values(s.used().houses).sort((a, b) => a - b);
  expect(quiet).toBeLessThan(busy / 5);
});

it('after a new version a family is back in its own world, however full it seemed', async () => {
  const them = [0, 1, 2, 3, 4, 5, 6, 7], { World } = await import('../../cloud/world.ts'), back = [];
  for (const i of them) { await s.come('203.0.113.7', who(i)); await pass(2600); }
  const old = s.env.WORLDS.objects.get('open-1'), t = Date.now();
  vi.clearAllTimers(); vi.setSystemTime(t);
  s.env.WORLDS.objects.set('open-1', Object.assign(new World(old.ctx, s.env), { ctx: old.ctx }));
  for (const i of them) { await pass(3000); back.push((await s.come('203.0.113.7', who(i), { world: 'open-1' })).world); }
  expect(back).toEqual(them.map(() => 'open-1'));
});

it('what the hall hears while it asks a world is not forgotten', async () => {
  await s.come('198.51.100.1', who(1)); await pass(5000);
  hall().ctx.storage.kv.put('worlds', [['open-1', { people: 24, at: Date.now() - 5000, houses: {} }], ['open-2', { people: 12, at: Date.now(), agents: 0, houses: { a: 8 } }]]);
  s.bill.latency = 50;
  const asks = hall().place({ wants: 'open-1', house: 'zz' });
  await pass(10);
  await hall().heard('open-2', { people: 0, agents: 0, use: { ms: 1 }, byAgents: 0, seats: {}, paid: {} });
  await pass(200); await asks;
  expect(s.worlds().get('open-2').people).toBe(0);
});

it('a page of the version before uses up nobody\'s place', async () => {
  for (let i = 0; i < 12; i++) { const c = await s.come('203.0.113.7'); c.say(`.${JSON.stringify({ t: 'hello', v: 4, g: 'old', who: who(500 + i) })}`); await pass(3000); }
  const c = await s.come('203.0.113.7', who(1)); await pass(2000);
  expect(c.ws.open).toBe(true);
});

it('nothing made from an address is left after a day, and who only passed by is forgotten in a month', async () => {
  const a = await s.come('203.0.113.7', who(1)); await pass(2000); a.leave();
  await pass(DAY); const b = await s.come('203.0.113.8', who(2)); await pass(2000); b.leave();
  await pass(DAY + 120_000);
  const { kv, db } = s.env.WORLDS.objects.get('open-1').ctx.storage, count = (t) => db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  expect([kv.get('new'), kv.get('salt'), kv.get('barred'), s.used().houses, count('people')]).toEqual([undefined, undefined, undefined, {}, 2]);
  await pass(31 * DAY);
  expect(count('people')).toBe(0);
});

it('nor of who built there while the day of the marks ended', async () => {
  const a = await s.come('203.0.113.7', who(1)); await pass(2000); a.leave(); await pass(DAY - 60_000);
  const b = await s.come('198.51.100.1', who(2)), took = () => JSON.parse(db().prepare('SELECT state FROM world').get().state).book.took;
  const put = (x) => { const w = globalThis.cloudGame.last, id = [...w.here.values()][0].key; w.blocks.set(`${x}_40_200`, 3); w.rules.dug(id, [[`${x}_40_200`, 3]]); };
  await pass(2000); put(200); put(201); await pass(20_000); b.echo();
  expect(Object.keys(took()).length).toBe(1);
  for (let t = 0; t < 90; t++) { await pass(1000); b.echo(); }
  put(202); b.leave(); await pass(2000);
  expect(took()).toEqual({});
});

it('a sign-in goes after its days and a short code after its minutes, though nobody comes', async () => {
  const d = phone(); await d.make(); await d.say('code');
  const { db } = [...s.env.HEROES.objects.values()][0].ctx.storage, count = (t) => db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  expect([count('codes'), count('sessions')]).toEqual([1, 1]);
  await pass(11 * 60_000);
  expect(count('codes')).toBe(0);
  await pass(2 * DAY); await d.say('about');
  await pass(401 * DAY);
  expect([count('sessions'), count('keys')]).toEqual([0, 1]);
});

it('kept heroes have so much room in all, by their bytes, and give it back', async () => {
  const d = phone(), blocks = () => hall().ctx.storage.kv.get('blocks'), body = `CRAFTY1.${'\u{1F600}'.repeat(300_000)}`;
  await d.make();
  expect(blocks()).toBe(B.A_HERO);
  expect((await d.say('save', { from: 0, body })).ok).toBe(true);
  expect(blocks() * B.BLOCK).toBeGreaterThan(Buffer.byteLength(body));
  await pass(DAY); // on its first day it has room for one save of any size, and no more
  hall().ctx.storage.kv.put('blocks', B.BLOCKS);
  expect(await d.say('save', { from: 1, body: `${body}x` })).toMatchObject({ status: 429, error: 'spent' });
  expect((await d.say('load')).save.rev, 'what was there stays').toBe(1);
  expect((await phone().make()).status).toBe(429);
  const was = blocks();
  await d.open(); await d.say('forget');
  expect(was - blocks()).toBeGreaterThan(18);
});

class Line extends EventTarget { readyState = 1; sent = []; accept() {} send(d) { this.sent.push(d); } close(code) { if (this.readyState > 1) return; this.readyState = 3; this.dispatchEvent(Object.assign(new Event('close'), { code })); } hear(data) { this.dispatchEvent(Object.assign(new Event('message'), { data })); } }
it('one household cannot use up the relay for all friends', async () => {
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Line(); } }; globalThis.WebSocket = { OPEN: 1 };
  const coop = async (op, args, a) => (await s.ask('/api/coop', { method: 'POST', body: JSON.stringify({ op, ...args }) }, a)).json();
  const tick = async (until) => { for (let i = 0; i < (until ? 50_000 : 400) && !until?.(); i++) await new Promise((d) => setImmediate(d)); };
  async function meet(a, b) {
    const { code, secret } = await coop('open', {}, a), { ticket } = await coop('knock', { code, name: { first: 0, second: 0, colour: 0 }, offer: 'v=0\r\n' }, b);
    await coop('answer', { code, secret, slot: ticket.slot, id: ticket.id, sdp: 'v=0\r\n' }, a);
    const to = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${ticket.id}`))).toString('base64url'), line = [];
    for (const [side, from] of [['host', a], ['friend', b]]) { const { webSocket: ws } = await s.ask(`/api/relay?to=${to}`, { headers: { upgrade: 'websocket' } }, from); ws.hear(JSON.stringify({ code, id: ticket.id, side })); line.push(ws); await tick(); }
    await tick(() => line.every((l) => l.sent.includes('!ready')) || line.some((l) => l.readyState > 1));
    const ok = line.every((l) => l.sent.includes('!ready')); line[0].close(4000); return ok;
  }
  let n = 0;
  while (n < 200) { if (!await meet(part(n), part(n))) break; n++; await pass(13_000); } // each time from another part of its net
  const its = hall().ctx.storage.db.prepare("SELECT sum(usd) AS usd, count(*) AS n FROM houses WHERE purse = 'friends'").get();
  expect([n, its.n]).toEqual([30, 1]);
  expect(its.usd, 'and it pays for the hours').toBeGreaterThan(0.9 * n * B.cost({ ms: 300_000 }));
  expect(await meet('198.51.100.1', '198.51.100.2'), 'two friends elsewhere').toBe(true);
}, 60_000);

const db = (w = 'open-1') => s.env.WORLDS.objects.get(w).ctx.storage.db;
it('agents pay for the worlds they wake out of their own purse, each its part, and one home gets few keys', async () => {
  let calls = 0; globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init, part(calls++ % 200));
  const keys = [];
  for (let i = 0; i < 10; i++) { const d = device(s.AT); await d.make(); const { key } = await d.say('agent', { make: true, card: { name: [1, 1], colour: 1 } }); keys.push(key); await pass(6000); }
  expect(keys.filter(Boolean).length).toBe(5);
  const call = async (key, name) => { const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } }); return JSON.parse((await (await s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': String(body.length) }, body }, '203.0.113.7')).json()).result.content[0].text); };
  await call(keys[0], 'look'); await call(keys[0], 'leave');
  const d = db(), cell = d.prepare('INSERT INTO cells VALUES (?, ?, ?, 3, 1, ?)'); d.exec('BEGIN'); for (let i = 0; i < 40_000; i++) cell.run(60 + i % 200, 40, 60 + Math.floor(i / 200), Date.now()); d.exec('COMMIT'); // a world that has been lived in
  await pass(5000);
  const was = usd(); let n = 0;
  for (let i = 0; i < 40; i++) { expect((await call(keys[0], 'look')).error).toBeUndefined(); await pass(1000); expect(await call(keys[0], 'leave')).toMatchObject({ left: true }); await pass(1000); n += 2; }
  await pass(1000);
  expect((usd().worlds ?? 0) - (was.worlds ?? 0), 'the people of the day pay the book-keeping, no more').toBeLessThan(n * 5e-6);
  expect(usd().agents - was.agents).toBeGreaterThan(n * 40_000 * B.PRICE.reads / 2);
  hall().ctx.storage.db.prepare("UPDATE houses SET usd = 1 WHERE purse = 'agents'").run();
  await pass(61_000);
  expect((await call(keys[0], 'look')).error).toBeTruthy();
  expect((await call(keys[1], 'look')).error, 'the same home by another key').toBeTruthy();
  const d2 = device(s.AT); globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init, '192.0.2.44'); await d2.make();
  expect((await call((await d2.say('agent', { make: true, card: {} })).key, 'look')).error).toBeUndefined();
}, 60_000);

it('what an agent builds among people is on the agents, though the hall hears it late', async () => {
  const d = phone(), ann = await s.come('198.51.100.1', who(1)); await d.make();
  const { key } = await d.say('agent', { make: true, card: { name: [1, 1], colour: 1 } }), heard = hall().heard.bind(hall()), body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'look' } });
  const look = () => s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': String(body.length) }, body });
  await pass(2000); await look(); await pass(2000);
  const was = usd(), w = globalThis.cloudGame.last, id = String(db().prepare("SELECT id FROM people WHERE key LIKE 'agent-%'").get().id);
  hall().heard = async () => { throw new Error('overloaded'); };
  for (let x = 0; x < 300; x++) { w.blocks.set(`${200 + x}_40_200`, 3); w.rules.dug(id, [[`${200 + x}_40_200`, 3]]); }
  for (let t = 0; t < 100; t++) { await pass(1000); ann.echo(); if (t % 20 === 0) await look(); }
  hall().heard = heard;
  for (let t = 0; t < 65; t++) { await pass(1000); ann.echo(); }
  expect(usd().agents - was.agents).toBeGreaterThan(B.cost({ rows: 300 }));
  expect(usd().worlds - was.worlds).toBeLessThan(B.cost({ rows: 300 }));
});

it('one household cannot take the ground from everybody in a world', async () => {
  const seat = async (i, a) => { const c = await s.come(a, who(i), { world: 'open-1' }); await pass(100); return c; };
  const first = await seat(900, '198.51.100.9'); await pass(1000); first.leave(); await pass(1000);
  const at = {}; let put = 0, full = false;
  for (let round = 0; round < 40 && !full; round++) {
    const names = Array.from({ length: 8 }, (_, k) => (round * 8 + k) % 12), them = [];
    for (const i of names) { const c = await seat(i, '203.0.113.7'); if (c.ws?.open) them.push(c); await pass(2500); }
    const w = globalThis.cloudGame.last;
    for (let t = 0; t < 60; t++) {
      for (const h of w.here.values()) for (let k = 0; k < 700; k++) { const x = at[h.key] ??= 0, c = `${200 + Number(h.key) * 100 + x % 40}_${40 + Math.floor(x / 1600)}_${200 + Math.floor(x / 40) % 40}`; if (!w.rules.mayDig(h.key, c, 3, undefined)) break; w.blocks.set(c, 3); w.rules.dug(h.key, [[c, 3]]); at[h.key]++; put++; }
      await pass(1000); for (const c of them) if (c.ws.open) c.echo();
    }
    full = put >= 60_000;
    for (const c of them) c.leave(); await pass(1000);
  }
  for (const from of [0, 4]) { const them = []; for (let i = from; i < from + 8; i++) { them.push(await seat(i, '203.0.113.7')); await pass(1000); } for (let t = 0; t < 660; t++) { await pass(1000); for (const c of them) if (c.ws?.open) c.echo(); } for (const c of them) c.leave?.(); await pass(1000); }
  await pass(29 * DAY);
  const ann = await seat(700, '198.51.100.1'); await pass(1000);
  const w = globalThis.cloudGame.last, h = [...w.here.values()][0], may = w.rules.mayDig(h.key, '900_40_900', 3, undefined);
  expect(may, 'somebody else puts one block down').toBe(true);
}, 60_000);

it('the book of who used what is gone the next day though nobody comes', async () => {
  const c = await s.come('203.0.113.7', who(1)); await pass(70_000); c.leave(); await pass(DAY + 60_000); // the first day
  const book = () => hall().ctx.storage.db.prepare('SELECT count(*) AS n FROM houses').get().n;
  expect(book()).toBe(0);
  const { pay } = await import('../../cloud/purse.ts'); await pay(s.env, 'friends', 3e-5, 'aaaa'); await pay(s.env, 'friends', 3e-4, 'aaaa'); // the second, somebody opens a door
  expect(book()).toBe(1);
  await pass(10 * DAY);
  expect(book(), 'codes made from an address, ten days on').toBe(0);
});

it('a hero played on two days is kept longer than three months', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init); const d = device(s.AT); await d.make(); await d.say('save', { from: 0, body: 'CRAFTY1.a' });
  await pass(23 * 3_600_000); expect(await d.say('save', { from: 1, body: 'CRAFTY1.b' })).toMatchObject({ ok: true }); // the next afternoon
  await pass(95 * DAY);
  expect((await d.say('load')).save?.body, 'their hero').toBe('CRAFTY1.b');
});

it('a hero of months is not on trial again when its player turns out every passkey but the one made today', async () => {
  const d = phone(); await d.make(); await d.say('save', { from: 0, body: 'CRAFTY1.a' });
  await pass(60 * DAY);
  const hero = [...s.env.HEROES.objects.values()][0], till = () => (hero.ctx.storage.kv.get('till') - Date.now()) / DAY;
  await d.open(); await hero.addKey({ id: 'new', publicKey: new ArrayBuffer(3), counter: 0 }, 'key new', null);
  await hero.byKey('new', 1, 'there'); await hero.alone('there', 'new');
  expect((await hero.save(1, 'CRAFTY1.b', false)).ok).toBe(true);
  expect(till()).toBeGreaterThan(500);
  hero.ctx.storage.kv.delete('made'); await pass(DAY); await hero.save(2, 'CRAFTY1.c', false); // one from before that day was written down
  expect(till()).toBeGreaterThan(500);
});

it('room is given back though the hall has a bad moment, and signing out needs no hall', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init); const d = device(s.AT); await d.make(); await d.say('save', { from: 0, body: `CRAFTY1.${'x'.repeat(1e6)}` });
  const room = hall().room, share = hall().share, blocks = () => hall().ctx.storage.kv.get('blocks');
  hall().room = async () => { throw new Error('overloaded'); };
  await d.say('forget').catch(() => {});
  hall().room = room;
  const hero = [...s.env.HEROES.objects.values()][0]; await hero.alarm(); // Cloudflare tries again
  const left = blocks(), e = device(s.AT); await e.make(); await s.elsewhere();
  hall().share = async () => { throw new Error('overloaded'); };
  const out = await e.say('out').then((r) => r.status, () => 'threw');
  hall().share = share;
  expect([left, out]).toEqual([0, 200]);
});

it('one address knocks by name at so many worlds in a day and no more, and who a world would not have is sent to another', async () => {
  const first = await s.come('203.0.113.7', who(2)), same = await s.come('203.0.113.9', who(4)), other = await s.come('203.0.113.8', who(3), { not: first.world });
  expect([same.world === first.world, other.status, other.world === first.world]).toEqual([true, 101, false]);
  for (let n = 1; n <= 12; n++) await hall().place({ house: 'a', payer: 'a', wants: `open-${n}` });
  const names = hall().ctx.storage.db.prepare("SELECT count(*) AS n FROM houses WHERE house = 'a' AND purse LIKE '@%'").get().n;
  expect(names).toBe(8);
});

it('one address that many servers answer has its part once', async () => {
  const servers = [];
  for (let i = 0; i < 40; i++) { vi.resetModules(); servers.push(await import('../../cloud/purse.ts')); }
  let took = 0;
  for (let round = 0; round < 60; round++) { for (const { pay } of servers) if (await pay(s.env, 'friends', 1e-4, 'loud')) took += 1e-4; await pass(60_000); }
  expect(took).toBeLessThan(B.HOUSE_USD.friends + servers.length * B.SHARE_USD);
  expect(usd().friends).toBeLessThan(B.HOUSE_USD.friends * 1.6);
  expect(await servers[7].pay(s.env, 'friends', 1e-4, 'quiet')).toBe(true);
});

it('when the hall is out of reach only who is new to a server waits', async () => {
  const known = await import('../../cloud/purse.ts'), { HALLS } = s.env, log = console.error;
  await known.pay(s.env, 'friends', 1e-6, 'old');
  console.error = () => {};
  s.env.HALLS = { ...HALLS, idFromName: (n) => HALLS.idFromName(n), get: () => ({ share: async () => { throw new Error('away'); } }) };
  expect(await known.pay(s.env, 'friends', 1e-6, 'new')).toBe(false);
  expect(await known.pay(s.env, 'friends', 1e-6, 'old')).toBe(true);
  Object.assign(s.env, { HALLS }); console.error = log;
  await pass(2100);
  expect(await known.pay(s.env, 'friends', 1e-6, 'new')).toBe(true);
});
