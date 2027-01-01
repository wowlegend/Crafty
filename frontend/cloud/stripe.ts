// stripe.ts: the few things the till (cloud/till.ts) asks of Stripe. A card never comes near this server: it is typed on Stripe's own page, and what is
// heard of it here is that it was paid, by asking. The key is a secret of the Worker's, made for these few calls and no others.
import type { Came, OnSale, Sold } from '../src/data/shop.ts';
import type { Env } from './env.ts';

/** From this on Stripe can be the seller (docs.stripe.com/payments/managed-payments). A version is named so that a newer one changes nothing here unasked. */
const VERSION = '2025-03-31.basil';
/** How long a payment page stays open: it is the same one for everybody who means to pay for that hero, so that nobody pays twice. */
export const PAGE_MS = 3_600_000;
const PRICES_MS = 10 * 60_000;
/** Whether anything is sold here: a secret says so, and no commit can. */
export const isOpen = (env: Env) => env.SHOP === 'yes' && !!env.STRIPE_KEY;
/** Whether anything ever was. A shop that is shut again sells nothing more; what was paid for stays its player's, on every device, and can still be given back. */
export const wasOpen = (env: Env) => isOpen(env) || (env.SHOP === 'shut' && !!env.STRIPE_KEY);

export interface Charge { refunded: boolean; disputed: boolean; id: string }
export interface Session { id: string; url: string | null; /** In seconds. */ created: number; status: 'open' | 'complete' | 'expired'; payment_status: 'paid' | 'unpaid' | 'no_payment_required'; metadata: Record<string, string> | null; payment_intent: { id: string; latest_charge: Charge | null } | null }
interface Price { id: string; lookup_key: Sold; unit_amount: number; currency: string }

type Field = string | number | boolean | undefined | { [k: string]: Field } | Field[];
/** As Stripe wants its fields: `line_items[0][price]=...`. */
function form(fields: Record<string, Field>) {
  const out = new URLSearchParams(), put = (name: string, v: Field) => {
    if (v === undefined) return;
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) put(`${name}[${k}]`, x); else out.append(name, String(v));
  };
  for (const [k, v] of Object.entries(fields)) put(k, v);
  return out;
}

/** Stripe said no, or nothing. `status` 0: it was not reached. */
export class Unheard extends Error { status: number; constructor(status: number, what: string) { super(what); this.status = status; } }

async function ask<T>(env: Env, path: string, fields: Record<string, Field> = {}, { post = false, once = '' } = {}): Promise<T> {
  const body = form(fields), at = env.STRIPE_AT || 'https://api.stripe.com';
  let res: Response;
  try {
    res = await fetch(`${at}/v1/${path}${!post && body.size ? `?${body}` : ''}`, {
      method: post ? 'POST' : 'GET', signal: AbortSignal.timeout(15_000), ...(post && { body }),
      headers: { authorization: `Bearer ${env.STRIPE_KEY}`, 'stripe-version': VERSION, ...(once && { 'idempotency-key': once }) },
    });
  } catch (err) { throw new Unheard(0, `${path}: ${err instanceof Error ? err.name : 'no answer'}`); }
  const said = await res.json().catch(() => null) as (T & { error?: { code?: string; type?: string; message?: string } }) | null;
  // What it says is for the log, and never holds the key; a key without the right to this is a fault somebody has to see, and not one to pass over.
  if (!res.ok || !said) throw new Unheard(res.status, `${path}: ${res.status} ${said?.error?.code ?? said?.error?.type ?? ''} ${said?.error?.message ?? ''}`.slice(0, 300));
  return said;
}

let priced: { at: number; key: string; all: Price[] } | null = null;
/** What each thing costs now. Kept for ten minutes: a price is asked for by whoever looks. */
async function prices(env: Env, items: readonly Sold[]): Promise<Price[]> {
  const key = env.STRIPE_KEY ?? '';
  if (!priced || priced.key !== key || Date.now() - priced.at > PRICES_MS) priced = { at: Date.now(), key, all: (await ask<{ data: Price[] }>(env, 'prices', { lookup_keys: [...items], active: true })).data };
  return priced.all;
}
export const onSale = async (env: Env, items: readonly Sold[]): Promise<OnSale[]> => (await prices(env, items)).map((p) => ({ item: p.lookup_key, amount: p.unit_amount, currency: p.currency }));

/** A page at Stripe's to pay `item` for the hero `hero`, and where it leads back to. Null when it is not on sale. */
export async function payPage(env: Env, { item, items, hero, done, back, zh }: { item: Sold; items: readonly Sold[]; hero: string; done: string; back: string; zh: boolean }): Promise<Session | null> {
  const price = (await prices(env, items)).find((p) => p.lookup_key === item), metadata = { hero, item };
  if (!price) return null;
  return ask<Session>(env, 'checkout/sessions', {
    mode: 'payment', line_items: [{ price: price.id, quantity: 1 }], success_url: done, cancel_url: back, locale: zh ? 'zh' : 'en', expires_at: Math.floor((Date.now() + PAGE_MS) / 1000),
    metadata, payment_intent_data: { metadata }, ...(env.SHOP_SELLER === 'managed' && { managed_payments: { enabled: true } }),
  }, { post: true });
}

const WITH = { expand: ['payment_intent.latest_charge'] };
/** How a payment stands, or null for one that Stripe does not know. */
export async function session(env: Env, id: string): Promise<Session | null> {
  try { return await ask<Session>(env, `checkout/sessions/${id}`, WITH); } catch (err) { if (err instanceof Unheard && err.status === 404) return null; throw err; }
}
/** The payment pages that a charge was paid on: one, or none when it has nothing to do with the shop. */
export const sessionsOf = async (env: Env, intent: string) => (await ask<{ data: { id: string }[] }>(env, 'checkout/sessions', { payment_intent: intent, limit: 1 })).data.map((s) => s.id);

/** What came of it. Money a bank has called back is money given back, until the bank says otherwise. */
export async function cameOf(env: Env, s: Session): Promise<Came> {
  const charge = s.payment_intent?.latest_charge;
  if (s.payment_status !== 'paid') return s.status === 'expired' ? 'over' : 'open';
  if (charge?.refunded) return 'back';
  if (charge?.disputed) return (await ask<{ data: { status: string }[] }>(env, 'disputes', { charge: charge.id, limit: 1 })).data[0]?.status === 'won' ? 'paid' : 'back';
  return 'paid';
}
/** All of the money back to whoever paid. Said twice, it is one. */
export const giveBack = (env: Env, s: Session) => ask(env, 'refunds', { payment_intent: s.payment_intent?.id, metadata: { session: s.id } }, { post: true, once: `back-${s.id}` });

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
/** Whether Stripe wrote `raw`, within these minutes (docs.stripe.com/webhooks/signature). */
export async function signed(secret: string, raw: string, header: string, now = Date.now()): Promise<boolean> {
  const parts = header.split(',').map((p) => p.split('=') as [string, string]), at = parts.find(([k]) => k === 't')?.[1] ?? '', said = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!secret || !/^\d{10}$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const text = new TextEncoder(), key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), ours = hex(await crypto.subtle.sign('HMAC', key, text.encode(`${at}.${raw}`)));
  // Every letter is looked at, whatever the first ones were.
  return said.some((s) => s.length === ours.length && [...s].reduce((n, c, i) => n | (c.charCodeAt(0) ^ ours.charCodeAt(i)), 0) === 0);
}
