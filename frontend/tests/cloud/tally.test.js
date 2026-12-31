// How far players come is counted in totals for a day, and nobody is in them.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site } from '../_support/cloudSite.js';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', async () => ({ default: (await import('../_support/cloudSite.js')).smallGame }));

let s;
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 1) }); vi.resetModules(); s = await site(); });
afterEach(() => { vi.useRealTimers(); });
const say = (words, address) => s.ask('/api/world?count', { method: 'POST', body: JSON.stringify(words) }, address).then((r) => r.status);
const rows = () => s.env.TALLIES.objects.get('all')?.ctx.storage.db.prepare('SELECT day, word, n FROM counts').all().map((r) => [r.day, r.word, r.n]);

it('adds up what a rush of pages say in a few rows, by day and word alone', async () => {
  for (let i = 0; i < 300; i++) expect(await say(['opened', 'new', ...(i % 3 ? [] : ['drawn', 'drawn'])], `198.51.${i >> 8}.${i % 256}`)).toBe(204);
  await vi.advanceTimersByTimeAsync(26_000);
  expect(rows().sort()).toEqual([['2026-12-31', 'drawn', 100], ['2026-12-31', 'new', 300], ['2026-12-31', 'opened', 300], ['2026-12-31', 'writes', 1]]);
  expect(await say(['day1'], '198.51.100.1')).toBe(204);
  await vi.advanceTimersByTimeAsync(86_400_000);
  expect(rows()).toHaveLength(5);
});

it('takes no word it does not know, none from another site, and few from one address that goes on', async () => {
  expect(await say(['opened', 'my name is'])).toBe(400);
  expect(await say('opened')).toBe(400);
  expect((await s.ask('/api/world?count', { method: 'POST', body: '["opened"]', headers: { origin: 'https://elsewhere.test' } })).status).toBe(403);
  for (let i = 0; i < 500; i++) await say(['opened'], '203.0.113.9');
  await vi.advanceTimersByTimeAsync(26_000);
  expect(rows().find(([, word]) => word === 'opened')[2]).toBeLessThan(10);
});

it('leaves the doors to a class that all begin at one address', async () => {
  for (let i = 0; i < 75; i++) await say(['drawn'], '203.0.113.9');
  const door = await s.ask('/api/coop', { method: 'POST', body: JSON.stringify({ op: 'open' }) }, '203.0.113.9');
  expect(door.status).toBe(200);
});
