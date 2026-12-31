// Villages that friends keep together (cloud/hall.ts own): only who has the name comes in, all of it is everybody's, it is there after a sleep,
// and it has a purse of its own and not the open worlds'.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
