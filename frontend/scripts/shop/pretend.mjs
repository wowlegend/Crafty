#!/usr/bin/env node
/**
 * pretend.mjs: a Stripe that takes no money: as much of its API as the till asks of it (cloud/stripe.ts), and a payment page with two buttons. A whole purchase
 * is tried against it, by tests in Node (`new Pretend()`) and by a browser (scripts/cloud/see-shop.mjs), which is pointed at it by the Worker's STRIPE_AT.
 *   node scripts/shop/pretend.mjs --port 8799 --hook http://localhost:8787/api/hero?stripe
 * On its page: Pay, Pay and lose the line (paid, and the way back never comes), Give up. POST /pretend/refund?session=..., /pretend/dispute?session=...&won=yes: what Stripe or a
 * bank does by itself.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export const KEY = 'rk_test_pretend', SECRET = 'whsec_pretend';
const id = (kind) => `${kind}_${randomBytes(12).toString('hex')}`;
/** `a[b][0]=c` as Stripe reads it. */
function fields(params) {
  const bare = () => Object.create(null), out = bare(); // whatever a field is called, it is only ever a field
  for (const [k, v] of params) { const path = k.replaceAll(']', '').split('['); let at = out; for (const p of path.slice(0, -1)) at = at[p] ??= bare(); at[path.at(-1)] = v; }
  return out;
}

export class Pretend {
  prices = [{ id: 'price_founder', lookup_key: 'founder', unit_amount: 1999, currency: 'usd', active: true }];
  products = new Map(); hooks = new Map();
  sessions = new Map(); charges = new Map(); disputes = new Map(); said = new Map(); log = [];
  /** `down`: it does not answer. `tell(event, signature)`: its own call to the Worker. */
  down = false; tell = null;
  constructor({ at = 'https://pretend.test', tell = null, key = KEY } = {}) { this.at = at; this.tell = tell; this.key = key; }

  /** One request to its API: `{ status, body }`. */
  ask(method, url, auth, body, once) {
    const path = url.pathname.replace('/v1/', ''), f = fields(method === 'POST' ? new URLSearchParams(body) : url.searchParams), no = (status, code, message = code) => ({ status, body: { error: { code, message } } });
    this.log.push({ method, path, f });
    if (this.down) return no(500, 'api_error');
    if (auth !== `Bearer ${this.key}`) return no(401, 'api_key_invalid');
    if (once && this.said.has(once)) return this.said.get(once);
    const answer = this.#does(method, path, f, no);
    if (once && answer.status === 200) this.said.set(once, answer);
    return answer;
  }
  /** The last payment page that was opened, as its API tells of it. */
  last() { const s = [...this.sessions.values()].at(-1); return s ? this.#shown(s) : null; }
  #shown = (s) => { const charge = this.charges.get(s.payment_intent); return { ...s, payment_intent: s.payment_intent && { id: s.payment_intent, latest_charge: charge } }; };
  #does(method, path, f, no) {
    const ok = (body) => ({ status: 200, body: structuredClone(body) });
    if (path === 'prices' && method === 'POST') {
      if (f.transfer_lookup_key === 'true') for (const p of this.prices) if (p.lookup_key === f.lookup_key) p.lookup_key = null;
      this.prices.push({ id: id('price'), product: f.product, lookup_key: f.lookup_key, unit_amount: Number(f.unit_amount), currency: f.currency, active: true });
      return ok(this.prices.at(-1));
    }
    if (path === 'products' && method === 'POST') { this.products.set(f.id, { ...f, active: true }); return ok(this.products.get(f.id)); }
    if (path === 'products') return ok({ data: [...this.products.values()] });
    if (path.startsWith('products/')) { const p = this.products.get(path.slice(9)); return p ? ok(method === 'POST' ? Object.assign(p, f) : p) : no(404, 'resource_missing'); }
    if (path === 'webhook_endpoints' && method === 'POST') { const h = { id: id('we'), url: f.url, enabled_events: Object.values(f.enabled_events), metadata: f.metadata, secret: id('whsec') }; this.hooks.set(h.id, h); return ok(h); }
    if (path === 'webhook_endpoints') return ok({ data: [...this.hooks.values()].map(({ secret: _, ...h }) => h) });
    if (path.startsWith('webhook_endpoints/')) return this.hooks.delete(path.slice(18)) ? ok({ deleted: true }) : no(404, 'resource_missing');
    if (path === 'prices') return ok({ data: this.prices.filter((p) => p.active && Object.values(f.lookup_keys ?? {}).includes(p.lookup_key)) });
    if (path === 'disputes') return ok({ data: [this.disputes.get(f.charge)].filter(Boolean) });
    if (path === 'refunds') {
      const charge = this.charges.get(f.payment_intent);
      if (!charge) return no(404, 'resource_missing');
      if (charge.refunded) return no(400, 'charge_already_refunded');
      charge.refunded = true;
      void this.#told('charge.refunded', charge);
      return ok({ id: id('re'), status: 'succeeded' });
    }
    if (path === 'checkout/sessions' && method === 'POST') {
      if (!this.prices.some((p) => p.id === f.line_items?.[0]?.price)) return no(400, 'resource_missing');
      if (Number(f.expires_at) - Date.now() / 1000 < 1790) return no(400, 'expires_at');
      const s = { id: id('cs_test'), object: 'checkout.session', url: '', created: Math.floor(Date.now() / 1000), status: 'open', payment_status: 'unpaid', metadata: f.metadata ?? {}, payment_intent: null, success_url: f.success_url, cancel_url: f.cancel_url, expires_at: Number(f.expires_at) };
      s.url = `${this.at}/pay/${s.id}`;
      this.sessions.set(s.id, s);
      return ok(this.#shown(s));
    }
    if (path === 'checkout/sessions') return ok({ data: [...this.sessions.values()].filter((s) => s.payment_intent === f.payment_intent).map(this.#shown) });
    const s = this.sessions.get(path.replace('checkout/sessions/', '').replace('/expire', ''));
    if (s?.status === 'open' && path.endsWith('/expire')) { s.status = 'expired'; s.url = null; }
    if (s && s.status === 'open' && s.expires_at < Date.now() / 1000) { s.status = 'expired'; s.url = null; }
    return s ? ok(this.#shown(s)) : no(404, 'resource_missing');
  }

  /** What somebody does on its page. Answers where the page then leads, or null when it can be paid no more. */
  pay(session) {
    const s = this.sessions.get(session);
    if (s?.status !== 'open') return null;
    Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: id('pi'), url: null });
    this.charges.set(s.payment_intent, { object: 'charge', id: id('ch'), refunded: false, disputed: false, payment_intent: s.payment_intent });
    void this.#told('checkout.session.completed', s);
    return s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id);
  }
  refund(session) { const c = this.charges.get(this.sessions.get(session)?.payment_intent); if (c) { c.refunded = true; return this.#told('charge.refunded', c); } }
  dispute(session, won = false) {
    const c = this.charges.get(this.sessions.get(session)?.payment_intent);
    c.disputed = true;
    this.disputes.set(c.id, { object: 'dispute', id: id('dp'), status: won ? 'won' : 'needs_response', payment_intent: c.payment_intent });
    return this.#told(won ? 'charge.dispute.closed' : 'charge.dispute.created', this.disputes.get(c.id));
  }
  #told(type, object) { const raw = JSON.stringify({ id: id('evt'), type, data: { object } }); return this.tell?.(raw, sign(raw)); }
}
export const sign = (raw, at = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${raw}`).digest('hex')}`;

const PAGE = (s) => `<!doctype html><meta name=viewport content="width=device-width"><title>Pretend Stripe</title><style>body{font:18px system-ui;max-width:26em;margin:3em auto;padding:0 1em}button{font:inherit;display:block;width:100%;margin:.6em 0;padding:.8em}</style>
<h1>A pretend payment page</h1><p>No card, no money. ${s.status === 'open' ? '$19.99, the founder\u2019s pack.' : 'This page is closed.'}</p>${s.status === 'open' ? `<form method=post><button name=do value=pay data-testid=pay>Pay</button><button name=do value=lost data-testid=lost>Pay, and lose the line</button><button name=do value=no data-testid=no>Give up</button></form>` : ''}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, port = Number(arg('port', 8799)), hook = arg('hook', '');
  const stripe = new Pretend({ at: `http://localhost:${port}`, tell: hook ? (raw, signature) => fetch(hook, { method: 'POST', body: raw, headers: { 'stripe-signature': signature } }).then((r) => console.log(`told the Worker: ${r.status}`), (e) => console.log(`the Worker did not hear: ${e.message}`)) : null });
  createServer(async (req, res) => {
    const url = new URL(req.url, stripe.at), chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString(), page = /^\/pay\/(\w+)$/.exec(url.pathname)?.[1], s = page && stripe.sessions.get(page);
    const send = (status, text, headers = {}) => { res.writeHead(status, headers); res.end(text); };
    if (url.pathname.startsWith('/v1/')) { const a = stripe.ask(req.method, url, req.headers.authorization, body, req.headers['idempotency-key']); return send(a.status, JSON.stringify(a.body), { 'content-type': 'application/json' }); }
    if (url.pathname === '/pretend/refund') { await stripe.refund(url.searchParams.get('session')); return send(200, 'given back'); }
    if (url.pathname === '/pretend/dispute') { await stripe.dispute(url.searchParams.get('session'), url.searchParams.get('won') === 'yes'); return send(200, 'disputed'); }
    if (url.pathname === '/pretend/last') return send(200, JSON.stringify(stripe.last()), { 'content-type': 'application/json' });
    if (!s) return send(404, 'no such page');
    if (req.method === 'GET') return send(200, PAGE(s), { 'content-type': 'text/html' });
    const does = new URLSearchParams(body).get('do'), to = does === 'no' ? s.cancel_url : stripe.pay(s.id);
    if (does === 'lost') return send(200, '<title>Lost</title><p data-testid=gone>The line broke after the payment.</p>', { 'content-type': 'text/html' });
    return send(303, '', { location: to ?? url.href });
  }).listen(port, () => console.log(`a pretend Stripe at http://localhost:${port}`));
}
