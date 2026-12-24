// One household, or one that is slow, unlucky or silent, against the server's purses and what it keeps (cloud/budget.ts, purse.ts, hall.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site, who } from '../_support/cloudSite.js';
import { device } from '../../scripts/cloud/passkey.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

const real = { fetch: globalThis.fetch }, DAY = 86_400_000;
let s, B;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 1), toFake: ['Date', 'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] }); vi.resetModules(); s = await site(); B = await import('../../cloud/budget.ts'); globalThis.cloudGame.ticks = 0; for (const k of ['warn', 'error']) vi.spyOn(console, k).mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); globalThis.fetch = real.fetch; });
const pass = (ms) => vi.advanceTimersByTimeAsync(ms), usd = () => s.used()?.usd ?? {}, hall = () => s.env.HALLS.objects.get('open');
const post = (path, body, address) => s.ask(path, { method: 'POST', body: JSON.stringify(body) }, address);
const phone = () => { globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init); return device(s.AT); };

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
  const was = usd().worlds;
  hall().heard = async () => { throw new Error('overloaded'); };
  for (let t = 0; t < 300; t++) { await pass(1000); c.echo(); }
  hall().heard = heard;
  await pass(61_000);
  expect(usd().worlds - was).toBeGreaterThan(B.cost({ ms: 360_000 }));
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
  await hall().heard('open-2', { people: 0, agents: 0, use: { ms: 1 }, seats: {}, houses: {} });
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
  hall().ctx.storage.kv.put('blocks', B.BLOCKS);
  expect(await d.say('save', { from: 1, body: `${body}x` })).toMatchObject({ status: 429, error: 'spent' });
  expect((await d.say('load')).save.rev, 'what was there stays').toBe(1);
  expect((await phone().make()).status).toBe(429);
  const was = blocks();
  await d.open(); await d.say('forget');
  expect(was - blocks()).toBeGreaterThan(18);
});
