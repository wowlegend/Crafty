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

/** The object of a world, new: what it had in its head is gone, and what it keeps is there. */
const anew = (world) => { const { objects } = s.env.WORLDS, was = objects.get(world), o = new was.constructor(was.ctx, s.env); o.ctx ??= was.ctx; was.ctx.storage.owner = o; objects.set(world, o); return o; };

it('when the worlds are shut whoever is inside goes home, and they open again as they were', async () => {
  const ann = await s.come('198.51.100.1', who(1)), bob = await s.come('198.51.100.2', who(2));
  await pass(2000, [ann, bob]);
  s.env.OPEN_WORLDS = 'no';
  expect((await s.ask('/api/world')).status, 'some title, anywhere').toBe(404);
  await pass(1000);
  expect([bye(ann), bye(bob), ann.ws.open, bob.ws.open]).toEqual([expect.stringContaining('"closed"'), expect.stringContaining('"closed"'), false, false]);
  await pass(20_000);
  expect(s.running(), 'timers left').toBe(0);
  s.env.OPEN_WORLDS = 'yes';
  expect((await s.come('198.51.100.1', who(1), { world: 'open-1' })).world).toBe('open-1');
});

it('nobody new is sent to a world where they could build next to nothing, and whoever has something there comes back to it', async () => {
  const ann = await s.come('198.51.100.1', who(1)), { blocks } = s.game().last;
  for (let i = 0; i < 40_001; i++) blocks.set(`${i}_1_1`, 3);
  await pass(61_000, [ann]);
  expect((await s.come('198.51.100.2', who(2))).world).toBe('open-2');
  ann.leave();
  await pass(11_000);
  expect(s.worlds().get('open-1').crowded, 'asleep too').toBe(true);
  expect((await s.come('198.51.100.3', who(3))).world).toBe('open-2');
  // The object is put away meanwhile, as it is within a minute, or by a new version of the game.
  const { db } = s.env.WORLDS.objects.get('open-1').ctx.storage, put = db.prepare('INSERT OR REPLACE INTO cells VALUES (?, 1, 5, 3, 1, 1)');
  db.exec('BEGIN');
  for (let i = 0; i < 40_010; i++) put.run(i);
  db.exec('COMMIT');
  await anew('open-1').alarm();
  await pass(1000);
  expect(s.worlds().get('open-1').crowded, 'after its alarm').toBe(true);
  anew('open-1');
  expect((await s.come('198.51.100.1', who(1), { world: 'open-1' })).world).toBe('open-1');
  await pass(1000);
  expect((await s.come('198.51.100.4', who(4))).world, 'as soon as its builder is back').toBe('open-2');
});

it('who comes back to a crowded world after a day finds what they built, though they had hardly played', async () => {
  const ann = await s.come('198.51.100.1', who(1)), db = s.env.WORLDS.objects.get('open-1').ctx.storage.db;
  await pass(6000, [ann]);
  const { id } = row('open-1', 'SELECT id FROM people')[0];
  ann.leave();
  await pass(11_000);
  db.exec("INSERT INTO people (key, seen, played) VALUES ('somebody-long-gone-0', 1, 0)");
  const gone = row('open-1', "SELECT id FROM people WHERE key LIKE 'somebody%'")[0].id, put = db.prepare('INSERT OR REPLACE INTO cells VALUES (?, 1, ?, 3, ?, 1)');
  db.exec('BEGIN');
  for (let i = 0; i < 40_010; i++) put.run(i, 5, gone);
  for (let i = 0; i < 20; i++) put.run(i, 9, id);
  db.exec('COMMIT');
  await pass(2 * DAY);
  await s.come('198.51.100.1', who(1), { world: 'open-1' });
  expect(row('open-1', 'SELECT who, count(*) AS n FROM cells GROUP BY who')).toEqual([{ who: id, n: 20 }]);
});

it('a world whose keeping is spoilt opens without it, and turns nobody away for good', async () => {
  const ann = await s.come('198.51.100.1', who(1));
  await pass(6000, [ann]);
  ann.leave();
  await pass(11_000);
  s.env.WORLDS.objects.get('open-1').ctx.storage.db.exec("UPDATE world SET state = '{\"gameTime\":'");
  const bob = await s.come('198.51.100.2', who(2));
  expect(bob.ws.sent.join()).toContain('"welcome"');
  expect(s.env.WORLDS.objects.get('open-1').ctx.storage.kv.get('spoilt'), 'for who looks into it').toBe('{"gameTime":');
  // One bad moment of the tables is not a spoilt world: what it knows is there the next time.
  bob.leave();
  await pass(11_000);
  const { ctx } = s.env.WORLDS.objects.get('open-1'), exec = ctx.storage.sql.exec;
  ctx.storage.db.exec(`UPDATE world SET state = '{"nightCount":7}'`);
  ctx.storage.sql.exec = function (q, ...with_) { if (q === 'SELECT * FROM cells') throw new Error('a bad moment'); return exec.call(this, q, ...with_); };
  expect((await s.come('198.51.100.3', who(3))).ws.sent.join(), 'and the page asks for another').toContain('"full"');
  ctx.storage.sql.exec = exec;
  await pass(2000);
  expect((await s.come('198.51.100.4', who(4), { world: 'open-1' })).ws.sent.join()).toContain('"welcome"');
  expect(s.game().last.began.nightCount).toBe(7);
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
  const o = s.env.WORLDS.objects.get('open-1'), [k, a, e] = [1, 2, 3].map((n) => String(row('open-1', `SELECT id FROM people WHERE key = '${who(n)}'`)[0].id)), { game } = s;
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
  const ann = device(s.AT), card = { name: [1, 1], colour: 1 }, plays = async (key) => (await s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': '200' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'note', arguments: { note: 'mine' } } }) }).then((r) => r.json())).result.isError ? 'no' : 'yes';
  await ann.make();
  const keys = (await Promise.all([1, 2].map(() => ann.say('agent', { make: true, card })))).map((r) => r.key);
  expect((await Promise.all(keys.map(plays))).sort()).toEqual(['no', 'yes']);
  await ann.say('agent', { make: false });
  expect(await Promise.all(keys.map(plays))).toEqual(['no', 'no']);
});

it('music is served to a class of children, and not to a machine that asks without end', async () => {
  let read = 0;
  s.env.ASSETS = { fetch: async () => { read += 1; return new Response(new Uint8Array(1000)); } };
  let ok = 0;
  for (let i = 0; i < 2000; i++) ok += Number((await s.ask('/music/day.mp3', { headers: { range: 'bytes=0-1' } })).status === 206);
  expect([ok, read]).toEqual([600, 600]);
});

it('three who want somebody gone send them out for a day, with what they built in the last hour and not what stood before', async () => {
  const kid = await s.come('198.51.100.8', who(9)), all = [kid];
  for (let i = 0; i < 3; i++) all.push(await s.come(`203.0.113.${i}`, who(i)));
  await pass(6 * 60_000, all);
  const id = (n) => String(row('open-1', `SELECT id FROM people WHERE key = '${who(n)}'`)[0].id), world = s.game().last;
  const builds = (z) => { for (let i = 0; i < 20; i++) { world.blocks.set(`${100 + i}_40_${z}`, 3); world.rules.dug(id(9), [[`${100 + i}_40_${z}`, 3]]); } };
  builds(100);
  await pass(11_000, all);
  row('open-1', `UPDATE cells SET at = ${Date.now() - 4 * 60 * 60_000}`); // since longer than an hour
  world.blocks.set('100_40_100', 5); world.rules.dug(id(9), [['100_40_100', 5]]); // a wall of the old house in another stone
  builds(130);
  await pass(11_000, all);
  // The word is up for more than an hour before the third of them comes by.
  for (let i = 0; i < 3; i++) { world.report(id(i), id(9)); await pass(35 * 60_000, all); if (i === 1) builds(160); }
  await pass(13_000, all);
  expect([kid.ws.open, row('open-1', 'SELECT z, count(*) AS n FROM cells GROUP BY z')]).toEqual([false, [{ z: 100, n: 20 }]]);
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

it('a home that had its share is told that, and not that all is closed', async () => {
  const { shut } = await import('../../cloud/purse.ts'), ask = () => s.ask('/api/world?why', {}, '198.51.100.77');
  expect((await ask()).status).toBe(426);
  const { houseOf } = await import('../../cloud/keep.ts'), { payer } = await houseOf(s.env, '198.51.100.77');
  shut('worlds', payer);
  const r = await ask();
  expect([r.status, r.headers.get('x-part')]).toEqual([429, 'yes']);
});

/** What a program at `key` hears when it calls a tool; and our own page's word about keys, from `address`. */
const calls = async (key, name = 'look') => JSON.parse((await (await s.ask('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } }) })).json()).result.content[0].text);
const own = async (body, address) => (await s.ask('/api/agent?own', { method: 'POST', body: JSON.stringify(body) }, address)).json();
const card = { name: [1, 1], colour: 1 };

it('a home that made its keys for today and goes on asking uses up nobody\'s day', async () => {
  for (let i = 0; i < 6; i++) await own({ make: true, card }, '203.0.113.5');
  const was = s.used().usd.agents;
  for (let i = 0; i < 300; i++) { expect((await own({ make: true, card }, '203.0.113.5')).error).toMatch(/busy|slow/); await vi.advanceTimersByTimeAsync(3000); }
  expect(s.used().usd.agents).toBe(was);
});

it('anybody makes a key without a kept hero, one home has one agent in a world and two in all, and who holds the key ends it', async () => {
  s.env.HEROES_KEPT = 'no';
  const mine = []; for (let i = 0; i < 5; i++) mine.push((await own({ make: true, card }, '203.0.113.5')).key);
  expect((await own({ make: true, card }, '203.0.113.5')).error, 'a sixth in one day').toBe('busy');
  const { key: other } = await own({ make: true, card }, '198.51.100.77');
  const worlds = []; for (const k of mine) worlds.push((await calls(k)).world ?? 'none');
  expect(worlds).toEqual(['open-1', 'open-2', 'none', 'none', 'none']);
  expect((await calls(other)).world).toBe('open-1');
  expect(await own({ stop: mine[0] }, '10.0.0.1')).toEqual({ agent: false });
  expect((await calls(mine[0])).error).toMatch(/not good/);
  await pass(61_000);
  expect((await calls(mine[2])).world, 'its place is free within a minute').toBeDefined();
  await calls(other, 'leave');
  await pass(20 * DAY); await calls(other); await pass(20 * DAY);
  expect((await calls(other)).error, 'a key that is played with lives on').toBeUndefined();
  await calls(other, 'leave'); await pass(31 * DAY);
  expect((await calls(other)).error).toMatch(/not good/);
}, 60_000);

it('an agent that two homes report is out of every world for a day with all it built, though it has left, and so are its owner\'s others', async () => {
  const kids = [await s.come('198.51.100.1', who(1)), await s.come('198.51.100.2', who(2))];
  await pass(6 * 60_000, kids);
  const [one, two] = [(await own({ make: true, card }, '203.0.113.5')).key, (await own({ make: true, card }, '203.0.113.5')).key], { key: other } = await own({ make: true, card }, '203.0.113.99');
  await calls(one);
  const id = String(row('open-1', "SELECT id FROM people WHERE key LIKE 'agent-%'")[0].id), world = s.game().last;
  for (let i = 0; i < 40; i++) { world.blocks.set(`${100 + i}_40_9`, 3); world.rules.dug(id, [[`${100 + i}_40_9`, 3]]); }
  await pass(80 * 60_000, kids); // it wrote its word long ago, and is gone
  expect((await calls(two)).world).toBe('open-1');
  const name = (n) => String(row('open-1', `SELECT id FROM people WHERE key = '${who(n)}'`)[0].id);
  world.report(name(1), id);
  await pass(2000, kids);
  expect(world.blocks.size).toBe(40);
  world.report(name(2), String(row('open-1', "SELECT id FROM people WHERE key LIKE 'agent-%' ORDER BY id DESC")[0].id)); // another of the same owner's
  await pass(2000, kids);
  expect(world.blocks.size).toBe(0);
  for (const k of [one, two]) expect((await calls(k)).error).toBeTruthy();
  const { key: three } = await own({ make: true, card }, '203.0.113.5');
  expect((await calls(three)).error).toMatch(/sent out today/);
  expect((await calls(other)).world).toBe('open-1');
  await pass(DAY + 60_000);
  expect((await calls(three)).error).toBeUndefined();
}, 60_000);
