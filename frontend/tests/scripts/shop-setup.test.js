// What the owner runs on their own computer (scripts/shop/setup.mjs), from the first question to an open shop, with a Stripe that takes no money and the real till.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site } from '../_support/cloudSite.js';
import { Pretend } from '../../scripts/shop/pretend.mjs';
import { clean, setUp, Stop } from '../../scripts/shop/setup.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', () => ({ default: () => ({}) }));

const AT = 'https://x.test', API = 'https://pretend.test', KEY = `rk_live_${'k'.repeat(30)}`, real = globalThis.fetch;
let s, stripe, said, asked;
/** The owner, who answers each question by the first line of `answers` whose word is in it. */
const owner = (answers) => {
  const of = (question) => { asked.push(question); const [, a] = Object.entries(answers).find(([word]) => question.includes(word)) ?? []; if (a === undefined) throw new Error(`nobody answers: ${question}`); return a; };
  return { tries: 2, wait: 0, say: (t) => said.push(t), secret: async (q) => of(q), line: async (q) => of(q), sure: async (q) => of(q), open() {}, put: async (secrets) => { Object.assign(s.env, secrets); } };
};
const ALL = { 'stay at': true, rehearsal: '', 'real key': KEY, 'a buyer write': 'help@example.com', 'Shall Stripe be the seller': true, 'Open the shop': true };
beforeEach(async () => {
  vi.resetModules();
  for (const k of ['warn', 'error']) vi.spyOn(console, k).mockImplementation(() => {});
  said = []; asked = [];
  s = await site({ HEROES_KEPT: 'no', STRIPE_AT: API }, AT);
  stripe = new Pretend({ key: KEY });
  stripe.prices = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin === AT) return s.ask(u.pathname + u.search, init);
    const a = stripe.ask(init.method ?? 'GET', u, init.headers.authorization, String(init.body ?? ''), init.headers['idempotency-key']);
    return Response.json(a.body, { status: a.status });
  };
});
afterEach(() => { globalThis.fetch = real; vi.restoreAllMocks(); });

it('makes the pack, its price and the way Stripe tells of payments, and opens the shop at the last yes', async () => {
  expect(await setUp(owner(ALL), { at: AT, api: API })).toBe(true);
  expect([...stripe.products.values()]).toMatchObject([{ id: 'the_last_fire_founder', tax_code: 'txcd_10201000' }]);
  expect(stripe.prices).toMatchObject([{ lookup_key: 'founder', unit_amount: 1999, currency: 'usd', product: 'the_last_fire_founder' }]);
  expect([...stripe.hooks.values()]).toMatchObject([{ url: `${AT}/api/hero?stripe` }]);
  expect(s.env).toMatchObject({ SHOP: 'yes', SHOP_SELLER: 'managed', SHOP_CONTACT: 'help@example.com', STRIPE_KEY: KEY });
  expect([...stripe.sessions.values()].map((p) => p.status)).toEqual(['expired', 'expired']); // no page is left that somebody could pay on
  expect(said.join('\n')).not.toMatch(/[rs]k_live_|whsec_/);
  // Run again, it makes nothing twice.
  await setUp(owner(ALL), { at: AT, api: API });
  expect([stripe.products.size, stripe.prices.length, stripe.hooks.size]).toEqual([1, 1, 1]);
});

it('opens nothing without that yes, and changes nothing for a key that may do too much, one of a sandbox, or an account that sells other things', async () => {
  expect(await setUp(owner({ ...ALL, 'Open the shop': false }), { at: AT, api: API })).toBe(false);
  expect(s.env.SHOP).toBeUndefined();
  delete s.env.STRIPE_KEY;
  for (const [answers, why] of [[{ 'stay at': false }, /connect the address first/], [{ 'real key': `sk_live_${'k'.repeat(30)}` }, /everything in your account/], [{ 'real key': `rk_test_${'k'.repeat(30)}` }, /not a real key/], [{ 'real key': '' }, /No key/], [{ 'a buyer write': 'me' }, /ask somebody/]]) {
    await expect(setUp(owner({ ...ALL, ...answers }), { at: AT, api: API })).rejects.toThrow(why);
  }
  stripe.products.set('other', { id: 'other', name: 'Another business' });
  await expect(setUp(owner({ ...ALL, 'sells other things': false }), { at: AT, api: API })).rejects.toThrow(Stop);
  expect(asked.at(-1)).toMatch(/Another business/);
  expect(s.env.STRIPE_KEY).toBeUndefined();
});

it('says what the key lacks, and never the key', async () => {
  const ask = stripe.ask.bind(stripe);
  stripe.ask = (method, url, ...rest) => (url.pathname.endsWith('/webhook_endpoints') ? { status: 403, body: { error: { message: `The key '${KEY}' lacks webhook_read` } } } : ask(method, url, ...rest));
  const why = await setUp(owner(ALL), { at: AT, api: API }).catch((e) => e.message);
  expect(why).toMatch(/lacks webhook_read[\s\S]*webhook_write/);
  expect(why).not.toContain(KEY);
  expect(clean(`whsec_abc and ${KEY}`)).toBe('(a key) and (a key)');
});
