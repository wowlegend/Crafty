// Villages that friends keep together (cloud/hall.ts own): only who has the name comes in, all of it is everybody's, it is there after a sleep,
// and it has a purse of its own and not the open worlds'.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fullAgain, spent } from '../../cloud/budget.ts';
import { site, who } from '../_support/cloudSite.js';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

let s;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 12), toFake: ['Date', 'performance', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] }); vi.resetModules(); s = await site({ VILLAGES: 'yes' }); });
afterEach(() => { vi.useRealTimers(); });
async function pass(ms, pages = []) { for (let t = 0; t < ms; t += 5000) { await vi.advanceTimersByTimeAsync(Math.min(5000, ms - t)); for (const p of pages) if (p.ws?.open) p.echo(); } }
const HOUR = 3_600_000, NONE = 'own-CDFHJKMNPQRT';

it('a village is there for whoever has its name, and for nobody else', async () => {
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' });
  expect(ann.world).toMatch(/^own-[A-Z2-9]{12}$/);
  await pass(5000, [ann]);
  const { rules, blocks } = s.game().last, id = String(s.env.WORLDS.objects.get(ann.world).ctx.storage.db.prepare('SELECT id FROM people').get().id);
  const put = (key, v) => { rules.dug(id, [[key, v]]); blocks.set(key, v); };
  put('900_1_100', 0); // far from anything that stands: in the open worlds it would close again
  for (let i = 0; i < 20; i++) put(`${100 + i}_5_100`, 3);
  await pass(60_000, [ann]);
  ann.leave();
  await pass(30_000);
  expect((await s.come('198.51.100.3', who(3))).world, 'a stranger').toBe('open-1');
  await pass(4 * 24 * HOUR);
  const bob = await s.come('203.0.113.2', who(2), { world: ann.world });
  expect([bob.world, s.game().last.blocks.size]).toEqual([ann.world, 21]);
  expect((await s.come('203.0.113.2', who(2), { world: NONE })).status).toBe(404);
  expect(s.env.WORLDS.objects.has(NONE), 'a guess wakes nothing').toBe(false);
  expect((await s.ask(`/api/world?why&world=${NONE}`)).status).toBe(404);
  expect((await s.ask(`/api/world?why&world=${ann.world}`)).status).toBe(426);
});

it('where they are not open yet nobody makes one or is told of any', async () => {
  s.env.VILLAGES = 'no';
  expect((await s.come('198.51.100.1', who(1), { world: 'own' })).status).toBe(404);
  expect((await s.ask('/api/world')).headers.get('x-villages')).toBe(null);
  s.env.VILLAGES = 'yes';
  expect((await s.ask('/api/world')).headers.get('x-villages')).toBe('yes');
});

it('four friends for an hour are paid by a purse of the villages, and neither the open worlds nor a friend\'s door pays', async () => {
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' }), all = [ann];
  for (let i = 2; i < 5; i++) all.push(await s.come(`198.51.100.${i}`, who(i), { world: ann.world }));
  for (let t = 0; t < HOUR; t += 5000) { await pass(5000, all); for (const p of all) for (let k = 0; k < 50; k++) p.say(new ArrayBuffer(40)); }
  expect(all.every((p) => p.ws.open)).toBe(true);
  for (const p of all) p.leave();
  await pass(60_000);
  const { usd } = s.used();
  expect([(usd.worlds ?? 0) < 1e-5, usd.friends ?? 0]).toEqual([true, 0]);
  expect(usd.villages).toBeGreaterThan(0.006);
  expect(usd.villages).toBeLessThan(0.02);
  expect(s.worlds().size, 'nobody is sent there').toBe(0);
});

it('pages that nobody sits at go home, and leave the villages\' day to who plays', async () => {
  const all = [];
  for (let i = 1; i < 6; i++) all.push(await s.come(`198.51.${i}.1`, who(i), { world: 'own' }));
  s.game().still = true;
  await pass(19 * 60_000, all);
  expect(all.every((p) => p.ws.open)).toBe(true);
  await pass(3 * 60_000, all);
  expect(all.map((p) => [p.ws.open, p.heard('bye')[0]?.r])).toEqual(all.map(() => [false, 'idle']));
  await pass(60_000);
  expect(s.used().usd.villages).toBeLessThan(0.02);
});

it('a household whose line broke on the way into a new one gets that one again', async () => {
  const goes = async () => { const p = await s.come('198.51.100.1', null, { world: 'own' }); p.leave(); await pass(20_000); return p.world; };
  expect(new Set([await goes(), await goes(), await goes(), await goes(), await goes()]).size).toBe(1);
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' });
  await pass(20_000, [ann]);
  expect((await s.come('198.51.100.1', who(2), { world: 'own' })).world, 'the first is hers now').not.toBe(ann.world);
});

it('a household makes three a day, and one that had its part goes home', async () => {
  const made = [];
  for (let i = 0; i < 4; i++) { const c = await s.come('198.51.100.1', who(i), { world: 'own' }); made.push(c.status); c.leave?.(); await pass(2000); }
  expect(made).toEqual([101, 101, 101, 503]);
  const ann = await s.come('203.0.113.1', who(9), { world: 'own' });
  s.env.HALLS.objects.get('open').ctx.storage.db.exec("UPDATE houses SET usd = 1 WHERE purse = 'villages'");
  await pass(130_000, [ann]);
  expect(ann.ws.open).toBe(false);
  expect((await s.come('203.0.113.1', who(9), { world: ann.world })).status).toBe(429);
});

it('when all is shut whoever is in a village goes home too', async () => {
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' });
  await pass(5000, [ann]);
  s.env.OPEN_WORLDS = 'no';
  await s.elsewhere();
  await s.ask('/api/world');
  await pass(2000, [ann]);
  expect(ann.ws.open).toBe(false);
});

it('ten dollars of a month and no more, whatever the others left', () => {
  const u = { day: '2026-12-24', usd: { villages: 0.4 }, past: { villages: 9.4 } }, now = Date.UTC(2026, 11, 24, 12);
  const more = { ...u, past: { villages: 9.7 } };
  expect([spent(u, 'villages', now), spent(more, 'villages', now), spent(more, 'friends', now), spent(more, 'worlds', now)]).toEqual([false, true, false, false]);
  expect(new Date(fullAgain(more, now, 'villages')).toISOString().slice(0, 10)).toBe('2027-01-01');
});

describe('whoever started it', () => {
  const db = (name) => s.env.WORLDS.objects.get(name).ctx.storage.db, idOf = (name, n) => String(db(name).prepare('SELECT id FROM people WHERE key = ?').get(who(n)).id);
  const starts = async () => { const ann = await s.come('198.51.100.1', who(1), { world: 'own' }); await pass(2000, [ann]); return ann; };
  const wishes = async (ann, w, pages = [ann]) => { s.game().last.wish({ by: idOf(ann.world, 1), ...w }); await pass(3000, pages); };

  /** The packing of a copy is real work, which no stepped clock hurries. */
  const until = async (done, page) => { for (let i = 0; i < 3000 && !done(); i++) { await pass(100, [page]); await new Promise((r) => { setImmediate(r); }); } expect(done()).toBe(true); };

  it('puts somebody out for good, whom neither the old link nor another name brings back, while friends still come by it', async () => {
    const ann = await starts(), bob = await s.come('198.51.100.2', who(2), { world: ann.world }), cat = await s.come('198.51.100.3', who(3), { world: ann.world });
    expect([ann, bob].map((p) => !!p.heard('welcome')[0].copies)).toEqual([true, false]);
    await wishes(ann, { y: 'out', of: idOf(ann.world, 2) }, [ann, bob, cat]);
    expect(bob.ws.open).toBe(false);
    const [link] = s.game().last.named;
    expect(link).toMatch(/^own-[A-Z2-9]{12}$/);
    await pass(11 * 60_000, [ann, cat]);
    cat.leave();
    await pass(400 * 24 * HOUR / 100, [ann]);
    const back = async (n, world) => { const p = await s.come(`203.0.113.${n}`, who(n), { world }); return p.heard('welcome')[0]?.name ?? p.heard('no')[0].why; };
    expect([await back(2, ann.world), await back(2, link), await back(22, ann.world)], 'him, and him by another name').toEqual(['removed', 'removed', 'gone']);
    expect([await back(3, ann.world), await back(4, link)], 'who was here, and who has the new link').toEqual([link, link]);
    expect((await s.ask(`/api/world?why&world=${link}`)).status).toBe(426);
  });

  it('is rid of him on the device he had looked in by, and lets back whoever has played there', async () => {
    const ann = await starts(), bob = await s.come('198.51.100.2', who(2), { world: ann.world }), look = await s.come('198.51.100.2', who(22), { world: ann.world }), cat = await s.come('198.51.100.3', who(3), { world: ann.world });
    await pass(1000, [ann, bob, look, cat]);
    look.leave();
    await pass(11 * 60_000, [ann, bob, cat]);
    cat.leave();
    await wishes(ann, { y: 'out', of: idOf(ann.world, 2) }, [ann, bob]);
    const back = async (n) => { const p = await s.come(`203.0.113.${n}`, who(n), { world: ann.world }); return p.heard('welcome')[0]?.name ?? p.heard('no')[0].why; }, [link] = s.game().last.named;
    expect([await back(22), await back(3), await back(1)]).toEqual(['gone', link, link]);
  });

  it('is one of them all: nobody else is asked, and a report does nothing', async () => {
    const ann = await starts(), bob = await s.come('198.51.100.2', who(2), { world: ann.world }), game = s.game().last;
    game.wish({ by: idOf(ann.world, 2), y: 'out', of: idOf(ann.world, 1) });
    for (const by of [2, 2, 2]) game.report(idOf(ann.world, by), idOf(ann.world, 1));
    await pass(5000, [ann, bob]);
    expect([ann.ws.open, bob.ws.open, game.named]).toEqual([true, true, []]);
  });

  it('shuts out with a new link whoever is not there, friends too, until they have it', async () => {
    const ann = await starts(), bob = await s.come('198.51.100.2', who(2), { world: ann.world });
    await pass(3000, [ann, bob]);
    bob.leave();
    await pass(1000, [ann]);
    await wishes(ann, { y: 'link' });
    const [link] = s.game().last.named, by = async (n, world) => { const p = await s.come(`203.0.113.${n}`, who(n), { world }); return p.heard('welcome')[0]?.name ?? p.heard('no')[0].why; };
    expect([await by(2, ann.world), await by(2, link), await by(1, ann.world)]).toEqual(['gone', link, link]);
  });

  it('has shut the old link even when the hall gives no other, and has one the next day', async () => {
    const ann = await starts();
    s.env.HALLS.objects.get('open').ctx.storage.db.prepare("INSERT INTO houses VALUES (?, 'links', 99)").run(ann.world);
    await wishes(ann, { y: 'link' });
    expect([s.game().last.named, s.game().last.lines]).toEqual([[], [[idOf(ann.world, 1), 'coop.village.noLink']]]);
    expect((await s.come('203.0.113.8', who(8), { world: ann.world })).heard('no')[0].why).toBe('gone');
    ann.leave();
    await pass(25 * HOUR);
    const again = await s.come('198.51.100.1', who(1), { world: ann.world });
    await pass(1000, [again]);
    expect(s.game().last.named).toHaveLength(1);
  });

  it('ends it, and nothing of it is left', async () => {
    const ann = await starts(), bob = await s.come('198.51.100.2', who(2), { world: ann.world });
    await wishes(ann, { y: 'end' }, [ann, bob]);
    expect([ann.ws.open, bob.ws.open, bob.heard('bye')[0].r]).toEqual([false, false, 'gone']);
    expect((await s.come('198.51.100.1', who(1), { world: ann.world })).status).toBe(404);
  });

  it('has the evening back that was taken down after it, whatever who did it puts there and however often they come back', async () => {
    const ann = await starts(), kept = () => s.env.WORLDS.objects.get(ann.world).ctx.storage.kv.get('copies') ?? [];
    const put = (x, z, v) => { const { rules, blocks } = s.game().last, k = `${x}_5_${z}`; rules.dug(idOf(ann.world, 1), [[k, v]]); blocks.set(k, v); };
    const settle = async (p, n) => { await until(() => kept().length && kept()[0].at > n, p); return kept()[0].at; };
    put(100, 100, 3);
    await pass(70_000, [ann]);
    await until(() => kept().length === 1, ann); // of one block
    for (let x = 101; x < 140; x++) put(x, 100, 3);
    await pass(40 * 60_000, [ann]);
    ann.leave();
    await pass(HOUR);
    // More than stood there is heaped up and taken down with it, and then a little, day after day.
    for (let visit = 0, last = kept()[0].at; visit < 14; visit++) {
      const bob = await s.come('198.51.100.2', who(2), { world: ann.world });
      last = await settle(bob, last);
      if (visit === 0) for (let x = 100; x < 160; x++) put(x, 200, 3);
      if (visit === 1) for (let x = 100; x < 160; x++) { put(x, 100, 0); put(x, 200, 0); }
      if (visit > 1) put(100 + visit, 300, visit % 2 ? 0 : 3);
      put(90, 100 + visit, 3);
      await pass(20_000, [bob]);
      bob.leave();
      await pass(visit < 6 ? 12 * 60_000 : 13 * HOUR);
    }
    const back = await s.come('198.51.100.1', who(1), { world: ann.world });
    await pass(2000, [back]);
    const { copies } = back.heard('welcome')[0];
    expect(copies.length).toBeLessThan(10);
    expect(copies.some(([, n]) => n >= 100), 'one with all of it').toBe(true);
  });

  it('tells whoever started it of a copy that is made while they are there', async () => {
    const ann = await starts(), { rules, blocks } = s.game().last;
    rules.dug(idOf(ann.world, 1), [['100_5_100', 3]]); blocks.set('100_5_100', 3);
    await until(() => ann.heard('copied').length > 0, ann);
    expect(ann.heard('copied').at(-1).copies.map(([, n]) => n)).toEqual([1]);
  });

  it('does not say its name to one it does not let in, who may be the first of somebody else\'s', async () => {
    const x = await s.come('198.51.100.1', null, { world: 'own' });
    x.say(`.${JSON.stringify({ t: 'hello', v: 5, g: 'x', who: who(9) })}`);
    expect(x.heard('no')[0]).toEqual({ t: 'no', why: 'version' });
  });

  it('has no copy of what nobody changed', async () => {
    const ann = await starts(), kept = () => s.env.WORLDS.objects.get(ann.world).ctx.storage.kv.get('copies') ?? [];
    s.game().last.rules.dug(idOf(ann.world, 1), [['100_5_100', 3]]); s.game().last.blocks.set('100_5_100', 3);
    await pass(70_000, [ann]);
    await until(() => kept().length === 1, ann);
    ann.leave();
    for (let d = 0; d < 4; d++) { await pass(24 * HOUR); const p = await s.come('198.51.100.1', who(1), { world: ann.world }); await pass(70_000, [p]); p.leave(); }
    expect(kept()).toHaveLength(1);
  });

  it('goes back to how it stood the day before, and back again', async () => {
    const ann = await starts(), all = () => db(ann.world).prepare('SELECT x, v FROM cells ORDER BY x').all().map((c) => [c.x, c.v]);
    const put = (n, x, v) => { const { rules, blocks } = s.game().last; rules.dug(idOf(ann.world, n), [[`${x}_5_100`, v]]); blocks.set(`${x}_5_100`, v); };
    const kept = () => s.env.WORLDS.objects.get(ann.world).ctx.storage.kv.get('copies') ?? [];
    for (let x = 100; x < 110; x++) put(1, x, 3);
    await pass(70_000, [ann]);
    ann.leave();
    await pass(24 * HOUR);
    const again = await s.come('198.51.100.1', who(1), { world: ann.world });
    await pass(2000, [again]);
    for (let x = 100; x < 110; x++) put(1, x, 0);
    put(1, 200, 5);
    await pass(20_000, [again]);
    expect(all().filter(([, v]) => v === 3)).toEqual([]);
    await until(() => kept().length === 1, again);
    const evening = kept()[0].at;
    s.game().last.wish({ by: idOf(ann.world, 1), y: 'back', n: evening });
    await until(() => !again.ws.open, again);
    expect(all()).toEqual(Array.from({ length: 10 }, (_, i) => [100 + i, 3]));
    const third = await s.come('198.51.100.1', who(1), { world: ann.world });
    expect(s.game().last.began.cells).toHaveLength(10);
    await pass(2000, [third]);
    await until(() => kept().length === 2, third);
    s.game().last.wish({ by: idOf(ann.world, 1), y: 'back', n: kept()[0].at });
    await until(() => !third.ws.open, third);
    expect(all().find(([x]) => x === 200), 'what stood until then is a copy too').toEqual([200, 5]);
    expect((await s.come('198.51.100.9', who(1), { world: ann.world })).heard('welcome')[0].copies.map(([at]) => at)).toContain(evening);
  });
});

it('a village nobody comes to for a year and a half goes, with its links and all that stood there', async () => {
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' });
  await pass(5000, [ann]);
  ann.leave();
  await pass(60_000);
  for (let d = 0; d < 560; d += 10) await vi.advanceTimersByTimeAsync(10 * 24 * HOUR);
  expect(s.env.HALLS.objects.get('open').ctx.storage.db.prepare('SELECT count(*) AS n FROM villages').get().n).toBe(0);
  expect((await s.come('198.51.100.1', who(1), { world: ann.world })).status).toBe(404);
});

it('says closed, and not gone, when there are none any more', async () => {
  const ann = await s.come('198.51.100.1', who(1), { world: 'own' });
  s.env.VILLAGES = 'no';
  expect((await s.ask(`/api/world?why&world=${ann.world}`)).status).toBe(410);
});

it('one that nobody got into goes the next day', async () => {
  const c = await s.come('198.51.100.1', null, { world: 'own' });
  await pass(20_000);
  expect(c.ws.open).toBe(false);
  await pass(26 * HOUR);
  expect((await s.come('198.51.100.1', who(1), { world: c.world })).status).toBe(404);
});
