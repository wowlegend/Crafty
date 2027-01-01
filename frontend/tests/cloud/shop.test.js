// A whole purchase, from the press to the refund, at the real till (cloud/till.ts) with a Stripe that takes no money (scripts/shop/pretend.mjs).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { site } from '../_support/cloudSite.js';
import { device } from '../../scripts/cloud/passkey.mjs';
import { KEY, Pretend, SECRET, sign } from '../../scripts/shop/pretend.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
vi.mock('crafty-game', () => ({ default: () => ({}) }));

const real = globalThis.fetch, DAY = 86_400_000, ON = { HEROES_KEPT: 'no', SHOP: 'yes', STRIPE_KEY: KEY, STRIPE_HOOK: SECRET, STRIPE_AT: 'https://pretend.test' };
let s, stripe;
const open = async (vars = ON) => {
  s = await site(vars);
  stripe = new Pretend();
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host !== 'pretend.test') return s.ask(u.pathname + u.search, init);
    const a = stripe.ask(init.method ?? 'GET', u, init.headers.authorization, String(init.body ?? ''), init.headers['idempotency-key']);
    return Response.json(a.body, { status: a.status });
  };
};
beforeEach(async () => { vi.useFakeTimers({ now: Date.UTC(2027, 0, 2), toFake: ['Date'] }); vi.resetModules(); for (const k of ['warn', 'error']) vi.spyOn(console, k).mockImplementation(() => {}); await open(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); globalThis.fetch = real; });

const shop = async (op, args = {}, d = null, address) => { const r = await s.ask('/api/hero?shop', { method: 'POST', body: JSON.stringify({ op, ...args }), headers: { cookie: d?.cookie ?? '' } }, address); return { status: r.status, ...await r.json().catch(() => ({})) }; };
const player = async () => { const d = device(s.AT); await d.make(); return d; };
const buy = (d) => shop('buy', { item: 'founder', adult: true }, d), pageOf = (r) => r.url.split('/').at(-1), came = (session, d) => shop('came', { session }, d);
const calls = (raw, signature = sign(raw)) => s.ask('/api/hero?stripe', { method: 'POST', body: raw, headers: { 'stripe-signature': signature } });
/** From now on Stripe says by itself what happens, and `heard` is done when the Worker has answered. */
let heard = null;
const hook = () => { stripe.tell = (raw, signature) => (heard = calls(raw, signature)); };

it('shut, it is not there, and neither is a kept hero; open, a hero is kept too', async () => {
  for (const vars of [{ HEROES_KEPT: 'no' }, { ...ON, SHOP: undefined }, { ...ON, SHOP: 'no' }, { ...ON, STRIPE_KEY: undefined }]) {
    vi.resetModules(); await open(vars);
    expect([(await shop('sale')).status, (await s.ask('/api/hero', { method: 'POST', body: '{"op":"about"}' })).status]).toEqual([404, 404]);
    expect((await calls('{"data":{"object":{"object":"none"}}}')).status).toBe(vars.STRIPE_KEY ? 200 : 404); // Stripe is heard as soon as there is a key, which is how the setup knows that all of it works
  }
  vi.resetModules(); await open();
  expect(await shop('sale')).toMatchObject({ status: 200, items: [{ item: 'founder', amount: 1999, currency: 'usd' }] });
  expect((await (await player()).say('about')).owns).toEqual([]);
});

it('shut again, it sells nothing more, and what was bought stays and goes back', async () => {
  const d = await player(), late = await player(), page = pageOf(await buy(d)), unpaid = pageOf(await buy(late));
  const { token } = await shop('wish', { item: 'founder', name: [3, 4] }, late);
  stripe.pay(page);
  s.env.SHOP = 'shut';
  hook();
  expect(await came(page, d)).toMatchObject({ state: 'paid' });
  expect([(await d.say('about')).owns, (await d.say('about')).shop]).toEqual([['founder'], undefined]);
  expect(await shop('sale')).toMatchObject({ status: 200, items: [] });
  for (const said of [await buy(late), await shop('wish', { item: 'founder' }, late), await shop('wished', { token }), await shop('treat', { token, adult: true })]) expect(said).toMatchObject({ status: 404, error: 'shut' });
  stripe.pay(unpaid); // whoever was at Stripe's page already
  expect((await heard).status).toBe(200);
  expect((await late.say('about')).owns).toEqual(['founder']);
  expect((await shop('refund', { session: page }, d)).owns).toEqual([]);
});

it('who pays has it, on every device, and is not forgotten', async () => {
  const d = await player();
  expect((await shop('buy', { item: 'founder' }, d)).error).toBe('adult');
  expect((await buy(null)).error).toBe('signin');
  const page = pageOf(await buy(d));
  expect(await shop('mine', {}, d)).toMatchObject({ owns: [], bought: [] });
  const back = new URL(stripe.pay(page));
  expect(back.pathname + back.search).toBe(`/?bought=${page}`);
  expect(await came(page, d)).toMatchObject({ state: 'paid', item: 'founder', mine: true });
  expect(await came(page)).toMatchObject({ state: 'paid', mine: false }); // from a browser that is nobody's
  expect((await d.say('about')).owns).toEqual(['founder']);
  expect((await buy(d)).owned).toBe(true);
  vi.setSystemTime(Date.now() + 700 * DAY);
  await [...s.env.HEROES.objects.values()][0].alarm();
  const other = device(s.AT); other.keys.push(...d.keys); await other.open();
  expect((await other.say('about')).owns).toEqual(['founder']);
});

it('a player who gives up has nothing, and the next who presses comes to the same page while it is open', async () => {
  const d = await player(), one = await buy(d);
  expect((await buy(d)).url).toBe(one.url);
  vi.setSystemTime(Date.now() + 2 * 3_600_000);
  const two = await buy(d);
  expect(two.url).not.toBe(one.url);
  expect(stripe.pay(pageOf(one))).toBe(null);
  expect(await shop('mine', {}, d)).toMatchObject({ owns: [] });
});

it('a line that breaks after the payment loses nothing: the game asks when it opens again, or Stripe has said it meanwhile', async () => {
  const d = await player();
  stripe.pay(pageOf(await buy(d)));
  expect(await d.say('about')).toMatchObject({ owns: [], due: true });
  expect(await shop('mine', {}, d)).toMatchObject({ owns: ['founder'] });
  const e = await player();
  hook();
  stripe.pay(pageOf(await buy(e)));
  expect((await heard).status).toBe(200);
  expect((await e.say('about')).owns).toEqual(['founder']);
});

it('paid twice, by a player and by their grown-up, the second has the money back and the pack stays', async () => {
  const d = await player(), { token } = await shop('wish', { item: 'founder', name: [1, 2] }, d), one = pageOf(await buy(d));
  // As if the first page had been closed to the second payer: each has a page of their own.
  const held = stripe.sessions.get(one); held.status = 'complete';
  const two = pageOf(await shop('treat', { token, adult: true }, null, '5.6.7.8'));
  held.status = 'open';
  expect(two).not.toBe(one);
  stripe.pay(two); stripe.pay(one);
  expect(await came(two)).toMatchObject({ state: 'paid' });
  expect(await came(one, d)).toMatchObject({ state: 'back' });
  expect([one, two].map((p) => stripe.charges.get(stripe.sessions.get(p).payment_intent).refunded)).toEqual([true, false]);
  expect((await shop('mine', {}, d)).owns).toEqual(['founder']);
  for (let i = 0; i < 3; i++) await came(one, d); // said again it gives back nothing more
  expect(stripe.log.filter((l) => l.path === 'refunds').length).toBe(1);
});

it('a grown-up pays from the link a child sent, learns only the name the game gave, and the child has it', async () => {
  const d = await player(), { token } = await shop('wish', { item: 'founder', name: [3, 4] }, d);
  expect((await shop('wish', { item: 'founder', name: [3, 4] }, d)).token).toBe(token);
  expect(await shop('wished', { token })).toEqual({ status: 200, item: 'founder', name: 'Gentle Owl', seller: 'own', given: false, sale: { item: 'founder', amount: 1999, currency: 'usd' }, contact: '' });
  expect((await shop('treat', { token })).error).toBe('adult');
  const back = new URL(stripe.pay(pageOf(await shop('treat', { token, adult: true }))));
  expect(back.pathname).toBe('/brand/gift.html');
  await came(back.searchParams.get('paid'));
  expect((await d.say('about')).owns).toEqual(['founder']);
  expect((await shop('wished', { token })).given).toBe(true);
  expect((await shop('wished', { token: '0'.repeat(32) })).status).toBe(404);
});

it('the money comes back at one press for thirty days, the pack goes and the hero stays; and a code from a friend cannot press it', async () => {
  const d = await player(), page = pageOf(await buy(d));
  await d.say('save', { from: 0, body: 'CRAFTY1.mine' });
  stripe.pay(page); await came(page, d);
  const friend = device(s.AT); await friend.say('redeem', { code: (await d.say('code')).code });
  expect((await shop('refund', { session: page }, friend)).error).toBe('prove');
  expect(await shop('refund', { session: page }, d)).toMatchObject({ owns: [], bought: [{ id: page, state: 'back' }] });
  expect([...stripe.charges.values()][0].refunded).toBe(true);
  expect((await d.say('load')).save.body).toBe('CRAFTY1.mine');
  const again = pageOf(await buy(d)); stripe.pay(again); await came(again, d);
  expect((await shop('mine', {}, d)).owns).toEqual(['founder']);
  vi.setSystemTime(Date.now() + 31 * DAY);
  await d.open();
  expect((await shop('refund', { session: again }, d)).error).toBe('late');
  expect((await shop('refund', { session: page }, d)).owns).toEqual(['founder']); // the first one again, as if its answer had been lost: it says how things stand, and moves no money
  expect(stripe.log.filter((l) => l.path === 'refunds').length).toBe(1);
});

it('money given back by hand or called back by a bank takes the pack along, and a won dispute brings it again', async () => {
  hook();
  const d = await player(), one = pageOf(await buy(d)), owns = async () => (await d.say('about')).owns;
  stripe.pay(one); await came(one, d);
  await stripe.dispute(one); expect(await owns()).toEqual([]);
  await stripe.dispute(one, true); expect(await owns()).toEqual(['founder']);
  await stripe.refund(one); expect(await owns()).toEqual([]);
});

it('a payment for a hero that is gone goes back, but not a year later', async () => {
  const d = await player(), page = pageOf(await buy(d));
  await d.say('forget');
  stripe.pay(page);
  expect((await came(page)).state).toBe('back');
  const e = await player(), old = pageOf(await buy(e));
  stripe.pay(old); await came(old, e); await e.open(); await e.say('forget');
  vi.setSystemTime(Date.now() + 365 * DAY);
  await came(old);
  expect(stripe.charges.get(stripe.sessions.get(old).payment_intent).refunded).toBe(false);
});

it('nobody gets it for a made-up payment, one for something else on the account, or a call that Stripe did not sign', async () => {
  const d = await player(), hero = [...s.env.HEROES.objects.keys()][0];
  expect((await came('cs_test_doesnotexist', d)).status).toBe(404);
  stripe.sessions.set('cs_test_elsewhere1', { id: 'cs_test_elsewhere1', created: Date.now() / 1000, status: 'complete', payment_status: 'paid', metadata: { plan: 'x' }, payment_intent: 'pi_x' });
  expect((await came('cs_test_elsewhere1', d)).status).toBe(404);
  const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { object: 'checkout.session', id: 'cs_test_elsewhere1', metadata: { hero, item: 'founder' } } } });
  expect([(await calls(raw, sign(raw, undefined, 'whsec_other'))).status, (await calls(raw, sign(raw, Math.floor(Date.now() / 1000) - 900))).status, (await calls(`${raw} `, sign(raw))).status, (await calls(raw)).status]).toEqual([400, 400, 400, 200]);
  expect((await d.say('about')).owns).toEqual([]);
});

it('while Stripe is down nothing is given and nothing lost, and one address cannot open pages without end', async () => {
  const d = await player(), page = pageOf(await buy(d));
  stripe.pay(page); stripe.down = true;
  expect((await came(page, d)).status).toBe(502);
  stripe.down = false;
  expect((await came(page, d)).state).toBe('paid');
  const e = await player(); let n = 0;
  for (; n < 50; n++) { vi.setSystemTime(Date.now() + 61_000); const r = await buy(e); if (!r.url) break; stripe.sessions.get(pageOf(r)).expires_at = 0; }
  expect(n).toBeLessThan(13);
});
