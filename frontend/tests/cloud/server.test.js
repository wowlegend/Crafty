// The whole server of the open worlds (cloud/), over stand-ins for Cloudflare's own parts: who gets in, who comes back to what they built,
// and what is left of anybody. The bill has a file of its own.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site, who } from '../_support/cloudSite.js';
import { device } from '../../scripts/cloud/passkey.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

const real = globalThis.fetch, HOUR = 3_600_000, DAY = 24 * HOUR;
let s;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12), toFake: ['Date', 'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] }); vi.resetModules(); s = await site(); });
afterEach(() => { vi.useRealTimers(); globalThis.fetch = real; });
/** Time goes by, and `pages` read what they are sent. */
async function pass(ms, pages = []) { for (let t = 0; t < ms; t += 5000) { await vi.advanceTimersByTimeAsync(Math.min(5000, ms - t)); for (const p of pages) if (p.ws?.open) p.echo(); } }
const row = (world, sql) => s.env.WORLDS.objects.get(world).ctx.storage.db.prepare(sql).all();
const bye = (p) => p.ws.sent.findLast((t) => typeof t === 'string' && t.includes('"bye"')) ?? '';

it('who built in one world is in that world again, though another is the fuller one', async () => {
  const all = [];
  for (let i = 0; i < 18; i++) { all.push(await s.come(`198.51.100.${i}`, who(i))); await pass(200, all); }
  const hers = await s.come('198.51.100.40', who(40)); // the nineteenth: a second world
  expect(hers.world).toBe('open-2');
  hers.leave();
  for (let i = 0; i < 3; i++) all[i].leave();
  await pass(10_000, all);
  expect((await s.come('198.51.100.41', who(41))).world).toBe('open-1');
  expect((await s.come('198.51.100.40', who(40), { world: 'open-2' })).world).toBe('open-2');
});

it('those whom a new version threw out find their world again', async () => {
  for (let i = 0; i < 18; i++) { await s.come(`198.51.100.${i}`, who(i)); await pass(200); }
  // Cloudflare starts every object anew and cuts its sockets: its memory is gone, its storage is not, and nobody tells the hall.
  const { World } = await import('../../cloud/world.ts'), old = s.env.WORLDS.objects.get('open-1');
  vi.clearAllTimers();
  s.env.WORLDS.objects.set('open-1', Object.assign(new World(old.ctx, s.env), { ctx: old.ctx }));
  const back = [];
  for (let i = 0; i < 18; i++) { await pass(300); back.push((await s.come(`198.51.100.${i}`, who(i), { world: 'open-1' })).world); }
  expect(back).toEqual(Array(18).fill('open-1'));
});

it('one home has eight places in a world and sixteen in all, whichever of its addresses it uses', async () => {
  for (const address of [() => '203.0.113.7', (i) => `2001:db8:1:2::${(i + 1).toString(16)}`]) {
    vi.resetModules();
    s = await site();
    const all = [];
    for (let i = 0; i < 24; i++) { await pass(3000, all); all.push(await s.come(address(i), who(i))); }
    const in_ = (world) => all.filter((c) => c.ws?.open && c.world === world).length;
    expect([in_('open-1'), in_('open-2'), all.filter((c) => c.ws?.open).length]).toEqual([8, 8, 16]);
  }
});

it('who was turned away, or said nothing, takes nobody\'s place and wakes nothing', async () => {
  const ann = await s.come('198.51.100.1', who(1));
  for (let i = 0; i < 17; i++) { await pass(2500, [ann]); await s.come(`203.0.113.${i % 3}`); }
  await pass(12_000, [ann]);
  expect((await s.come('198.51.100.2', who(2))).world).toBe('open-1');
  expect(s.worlds().get('open-1').people).toBe(2);
  ann.leave();
});

it('a page that reads nothing is let go, whatever it says', async () => {
  const deaf = await s.come('203.0.113.7', who(1));
  let kept = 0;
  for (let i = 0; i < 300 && deaf.ws.open; i++) { await vi.advanceTimersByTimeAsync(1000); if (deaf.ws.open) { deaf.say('q'); deaf.say(`q${i * 1000}`); kept = i; } }
  expect(kept).toBeLessThan(75);
});

it('a page that says more than any game does is shut, and one in its hardest fight is not', async () => {
  const fight = await s.come('198.51.100.1', who(1)), flood = await s.come('198.51.100.2', who(2)), long = await s.come('198.51.100.3', who(3));
  for (let t = 0; t < 60; t++) {
    await vi.advanceTimersByTimeAsync(1000);
    fight.echo();
    for (let i = 0; i < 40; i++) fight.say(`.${JSON.stringify({ t: 'x', a: 'y'.repeat(600) })}`);
    if (flood.ws.open) { flood.echo(); for (let i = 0; i < 120 && flood.ws.open; i++) flood.say('.{"t":"x"}'); }
    if (long.ws.open) { long.echo(); for (let i = 0; i < 2 && long.ws.open; i++) long.say(`.${JSON.stringify({ t: 'x', a: 'y'.repeat(60_000) })}`); }
  }
  expect([fight.ws.open, flood.ws.open, long.ws.open]).toEqual([true, false, false]);
});

it('when the day is used up everybody is told, nothing runs on, and the page can say so; the next day opens', async () => {
  const a = await s.come('198.51.100.1', who(1)), kv = s.env.HALLS.objects.get('open').ctx.storage.kv;
  kv.put('used', { ...kv.get('used'), usd: { worlds: 5 } });
  await pass(61_000, [a]);
  expect(bye(a)).toContain('"spent"');
  expect(a.ws.open).toBe(false);
  await pass(5000);
  expect(s.running(), 'timers left').toBe(0);
  expect((await s.come('198.51.100.2', who(2))).status).toBe(429);
  expect((await s.ask('/api/world?why')).status).toBe(429);
  await pass(13 * HOUR);
  expect((await s.ask('/api/world?why')).status).toBe(426);
  expect((await s.come('198.51.100.2', who(2))).status).toBe(101);
});

it('nobody there: nothing runs, whoever left and however', async () => {
  const a = await s.come('198.51.100.1', who(1)), b = await s.come('198.51.100.2'), c = await s.come('198.51.100.3');
  c.say('.{"t":"hello"}');
  await pass(1000);
  a.leave();
  await pass(20_000);
  expect([a, b, c].map((x) => x.ws.open)).toEqual([false, false, false]);
  expect(s.running()).toBe(0);
  expect(s.worlds().get('open-1').people).toBe(0);
});

it('nothing is kept of who came once, though nobody ever comes again', async () => {
  for (let i = 0; i < 5; i++) { const c = await s.come(`198.51.100.${i}`, who(i)); await pass(2000); c.leave(); await pass(1000); }
  const o = s.env.WORLDS.objects.get('open-1');
  expect(row('open-1', 'SELECT count(*) AS n FROM people')[0].n).toBe(5);
  for (let i = 0; i < 4 && o.ctx.storage.alarmAt !== null; i++) { vi.setSystemTime(o.ctx.storage.alarmAt + 1000); o.ctx.storage.alarmAt = null; await o.alarm(); }
  expect(Date.now() - Date.UTC(2026, 11, 24)).toBeLessThan(65 * DAY);
  expect(row('open-1', 'SELECT count(*) AS n FROM people')[0].n).toBe(0);
});

it('one address brings twelve new players a day into a world, and none once somebody from there was put out', async () => {
  let came = 0;
  for (let i = 0; i < 20; i++) { const c = await s.come('203.0.113.7', who(i)); await pass(3000); if (c.ws?.open) { came += 1; c.leave(); } }
  expect(came).toBe(12);
  const back = await s.come('203.0.113.7', who(3));
  await pass(3000, [back]);
  expect(back.ws.open).toBe(true);
});

it('whom the keeper of the site reports is out at once, with what they built, and does not come back by another name', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init, '198.51.100.9');
  const mine = device(s.AT), { mark } = await mine.make();
  s.env.KEEPER = mark;
  const keeper = await s.come('198.51.100.9', who(1), { cookie: mine.cookie }), other = await s.come('198.51.100.8', who(2)), eve = await s.come('203.0.113.7', who(3));
  await pass(1000, [keeper, other, eve]);
  const o = s.env.WORLDS.objects.get('open-1'), [k, a, e] = [1, 2, 3].map((n) => String(row('open-1', `SELECT id FROM people WHERE key ${n === 1 ? "LIKE 'hero-%'" : `= '${who(n)}'`}`)[0].id)), { game } = s;
  const world = game().last;
  for (let i = 0; i < 20; i++) { world.blocks.set(`${100 + i}_40_100`, 3); world.rules.dug(e, [[`${100 + i}_40_100`, 3]]); }
  await pass(11_000, [keeper, other, eve]);
  expect(row('open-1', 'SELECT count(*) AS n FROM cells')[0].n).toBe(20);
  world.report(a, e);
  await pass(2000, [keeper, other, eve]);
  expect(eve.ws.open, 'one player\'s word').toBe(true);
  world.report(k, e);
  await pass(13_000, [keeper, other]);
  expect([eve.ws.open, other.ws.open, row('open-1', 'SELECT count(*) AS n FROM cells')[0].n]).toEqual([false, true, 0]);
  for (const n of [3, 4]) { const again = await s.come('203.0.113.7', who(n)); await pass(1000, [keeper, other]); expect(again.ws.open).toBe(false); }
  void o;
});

it('a deleted hero leaves no agent of its own behind', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init);
  const ann = device(s.AT);
  await ann.make();
  const { key } = await ann.say('agent', { make: true, card: { name: [1, 1], colour: 1 } });
  expect(key).toMatch(/^crafty_/);
  const [, slip] = [...s.env.SLIPS.objects].find(([name]) => name.startsWith('agent ')), pass_ = JSON.parse(slip.ctx.storage.kv.get('text'));
  const o = await s.come('198.51.100.1', who(1));
  row('open-1', `INSERT INTO people (key, seen, x, y, z) VALUES ('agent-${pass_.hero}', 1, 1, 2, 3)`);
  slip.ctx.storage.kv.put('text', JSON.stringify({ ...pass_, world: 'open-1' }));
  await ann.say('forget');
  expect(row('open-1', "SELECT count(*) AS n FROM people WHERE key LIKE 'agent-%'")[0].n).toBe(0);
  o.leave();
});

it('of two keys asked for at once one plays on, and no key outlives the word of its owner', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init);
  const ann = device(s.AT), card = { name: [1, 1], colour: 1 }, plays = async (key) => (await s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': '200' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'note', arguments: { note: 'mine' } } }) })).status;
  await ann.make();
  const keys = (await Promise.all([1, 2].map(() => ann.say('agent', { make: true, card })))).map((r) => r.key);
  expect((await Promise.all(keys.map(plays))).sort()).toEqual([200, 401]);
  await ann.say('agent', { make: false });
  expect(await Promise.all(keys.map(plays))).toEqual([401, 401]);
});

it('music is served to a class of children, and not to a machine that asks without end', async () => {
  let read = 0;
  s.env.ASSETS = { fetch: async () => { read += 1; return new Response(new Uint8Array(1000)); } };
  let ok = 0;
  for (let i = 0; i < 2000; i++) ok += Number((await s.ask('/music/day.mp3', { headers: { range: 'bytes=0-1' } })).status === 206);
  expect([ok, read]).toEqual([600, 600]);
});

it('three who want somebody gone send them out for a day, and what they built stays', async () => {
  const kid = await s.come('198.51.100.8', who(9)), all = [kid];
  for (let i = 0; i < 3; i++) all.push(await s.come(`203.0.113.${i}`, who(i)));
  await pass(6 * 60_000, all);
  const id = (n) => String(row('open-1', `SELECT id FROM people WHERE key = '${who(n)}'`)[0].id), world = s.game().last;
  for (let i = 0; i < 20; i++) { world.blocks.set(`${100 + i}_40_100`, 3); world.rules.dug(id(9), [[`${100 + i}_40_100`, 3]]); }
  for (let i = 0; i < 3; i++) world.report(id(i), id(9));
  await pass(13_000, all);
  expect([kid.ws.open, row('open-1', 'SELECT count(*) AS n FROM cells')[0].n]).toEqual([false, 20]);
});

it('who keeps their hero is the same player in an open world on every device, with what they built before', async () => {
  globalThis.fetch = (url, init) => s.ask(new URL(url).pathname, init, '198.51.100.9');
  const phone = device(s.AT);
  const first = await s.come('198.51.100.9', who(1)); await pass(1000, [first]);
  const [{ id }] = row('open-1', 'SELECT id FROM people');
  first.leave(); await pass(1000);
  await phone.make();
  const again = await s.come('198.51.100.9', who(1), { cookie: phone.cookie }); await pass(1000, [again]); again.leave(); await pass(1000);
  const tablet = await s.come('203.0.113.7', who(2), { cookie: phone.cookie }); await pass(1000, [tablet]);
  expect(row('open-1', 'SELECT id FROM people')).toEqual([{ id }]);
  // And nobody says of themselves that they are somebody's hero.
  const [{ key }] = row('open-1', 'SELECT key FROM people'), liar = await s.come('203.0.113.9', key); await pass(1000, [tablet, liar]);
  expect(liar.ws.open).toBe(false);
});

it('an agent that only ever leaves pays for it itself', async () => {
  const a = await s.come('198.51.100.1', who(1)); await pass(1000, [a]); a.leave(); await pass(30_000);
  const usd = () => s.env.HALLS.objects.get('open').ctx.storage.kv.get('used').usd, was = usd().worlds, o = s.env.WORLDS.objects.get('open-1');
  for (let i = 0; i < 50; i++) { await o.agent('open-1', { key: 'x', card: {}, slip: 'agent one' }, { do: 'leave' }, 0); await pass(12_000); }
  expect(usd().agents).toBeGreaterThan(10 * (usd().worlds - was));
  let fast = 0;
  for (let i = 0; i < 60; i++) if (!('error' in await o.agent('open-1', { key: 'x', card: {}, slip: 'agent one' }, { do: 'leave' }, 0))) fast += 1;
  expect(fast).toBeLessThan(35);
});
