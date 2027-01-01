// till.ts: where money is paid: `POST /api/hero?shop` with `{ op, ... }`, shut unless the secret SHOP says 'yes'. Stripe's own page takes the card; what is given for it is given to a
// hero that is kept (cloud/hero.ts), and hangs there for every device of its player's.
//
// Whatever knocks leads to one question: the page that comes back from paying, Stripe's own call, the game that opens again after its line broke, a refund
// made by hand. Each only names a payment, `settle` asks Stripe how that stands, and the hero has what follows from the answer. So a knock that is lost, doubled, late
// or made up changes nothing. Only a payment page that was opened here, for that hero, gives anything: others on the same account do not.
//
// Whoever pays says that they are 18 or over. A player who is not sends a link (`wish`) to somebody who is, who pays from their own device and sees nothing of the hero
// but the name the game gave it.
import type { Env } from './env.ts';
import { PRICE } from './budget.ts';
import { pay } from './purse.ts';
import { houseOf, read, sealOf, signedIn } from './keep.ts';
import { cameOf, giveBack, isOpen, onSale, payPage, type Session, session as stripeSession, sessionsOf, signed, Unheard, wasOpen } from './stripe.ts';
import { nameText } from '../src/data/heroNames.ts';
import { BACK_DAYS, isSold, SOLD, type Came, type Sold } from '../src/data/shop.ts';

const DAY_MS = 86_400_000;
/** A wish is open for so long, and works until it came true. */
const WISH_MS = 30 * DAY_MS;
/** Payment pages in a day: for one hero, and from one net. */
const PAGES_A_HERO = 12, PAGES_A_NET = 40;
/** What an op takes of the 60 its caller has (api/_coop/rooms.js createLimiter). */
const COST: Record<string, number> = { sale: 1, mine: 2, wish: 5, wished: 2, buy: 6, treat: 6, came: 3, refund: 10 };
/** What is asked by whoever means to buy. The rest is about what was bought. */
const SELLS = ['wish', 'wished', 'buy', 'treat'];
const SESSION = /^cs_(?:live|test)_[A-Za-z0-9]{8,240}$/, TOKEN = /^[0-9a-f]{32}$/, HERO = /^[0-9a-f]{48}$/;
/** The page of whoever pays for somebody else. In a folder, for the rules at Cloudflare's own let no new file through at the top (scripts/cloud/flood-rules.mjs). */
const GIFT = '/brand/gift.html';
interface Wish { hero: string; item: Sold; name: [number, number] }

const hero = (env: Env, id: string) => env.HEROES.get(env.HEROES.idFromName(id));

/** Ask Stripe how this payment stands and let the hero have what follows. Money that buys nothing goes back: for what was owned already, or for a hero that was deleted
 *  meanwhile, in the days in which anybody has it back. */
async function settle(env: Env, id: string): Promise<{ hero: string; item: Sold; state: Came; page: Session } | null> {
  const page = await stripeSession(env, id), of = page?.metadata;
  if (!page || !HERO.test(of?.hero ?? '') || !isSold(of?.item)) return null; // the same account may sell other things
  const state = await cameOf(env, page), came = await hero(env, of!.hero).settled(page.id, state, page.payment_intent?.id ?? '');
  if (state !== 'paid' || came === 'kept' || (came === 'none' && Date.now() / 1000 - page.created > BACK_DAYS * 86_400)) return { hero: of!.hero, item: of!.item as Sold, state, page };
  console.warn('a payment that buys nothing goes back', { came, session: page.id });
  await giveBack(env, page);
  await hero(env, of!.hero).settled(page.id, 'back', page.payment_intent?.id ?? '');
  return { hero: of!.hero, item: of!.item as Sold, state: 'back', page };
}

/** Stripe's own call, which says that something changed (docs.stripe.com/webhooks). It is asked back all the same. Answered with anything but 200 it comes again, for three days. */
export async function stripeCalls(request: Request, env: Env): Promise<Response> {
  const no = (status: number) => new Response(null, { status });
  if (!env.STRIPE_KEY || !env.STRIPE_HOOK) return no(404); // with the shop shut too: money still goes back, and a bank still asks for it
  const raw = request.method === 'POST' ? await read(request, 400_000) : null;
  if (raw === null || !await signed(env.STRIPE_HOOK, raw, request.headers.get('stripe-signature') ?? '')) return no(400);
  const { data } = JSON.parse(raw) as { data: { object: { object: string; id: string; payment_intent?: string | null } } }, it = data.object;
  const ids = it.object === 'checkout.session' ? [it.id] : it.payment_intent ? await sessionsOf(env, it.payment_intent) : [];
  for (const id of ids) await settle(env, id);
  return no(200);
}

export async function shop(request: Request, env: Env, limit: (who: string, cost: number) => boolean, caller: string): Promise<Response> {
  const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } }), no = (error: string, status = 400) => reply({ error }, status);
  if (!wasOpen(env)) return no('shut', 404);
  const raw = await read(request, 2000);
  let asked: Record<string, unknown> | null = null;
  try { asked = JSON.parse(raw ?? '') as Record<string, unknown>; } catch { /* said below */ }
  const op = String(asked?.op);
  if (!asked || !Object.hasOwn(COST, op)) return no('shape');
  if (!isOpen(env) && SELLS.includes(op)) return no('shut', 404);
  if (!limit(caller, COST[op])) return no('slow', 429);
  const { payer } = await houseOf(env, caller), origin = new URL(request.url).origin, zh = asked.zh === true, seal = sealOf(env);
  const slip = (name: string) => env.SLIPS.get(env.SLIPS.idFromName(name));
  // What it costs here is written down with what kept heroes cost, and nobody who pays is turned away for it.
  await pay(env, 'heroes', 6 * PRICE.asks + 6 * PRICE.rows, payer);

  /** A page at Stripe's for that hero, the one that is open already if there is one. */
  const page = async (id: string, item: Sold, done: string, back: string) => {
    const its = hero(env, id);
    for (const open of await its.pending()) {
      const now = await settle(env, open);
      if (now?.page.status === 'open' && now.page.url && now.item === item) return reply({ url: now.page.url });
    }
    if ((await its.owns()).includes(item)) return reply({ owned: true });
    const day = new Date().toISOString().slice(0, 10);
    if (!await slip(`pages ${await seal(`${day} ${payer}`)}`).count(PAGES_A_NET, DAY_MS) || !await slip(`pages ${day} ${id}`).count(PAGES_A_HERO, DAY_MS)) return no('busy', 429);
    const made = await payPage(env, { item, items: SOLD, hero: id, done: `${origin}${done}`, back: `${origin}${back}`, zh });
    if (!made?.url) return no('sold', 409);
    if (!await its.begun(made.id, item, made.url)) return no('signin', 401);
    return reply({ url: made.url });
  };

  try {
    switch (op) {
      case 'sale': return reply({ items: isOpen(env) ? await onSale(env, SOLD) : [], contact: env.SHOP_CONTACT ?? '', seller: env.SHOP_SELLER === 'managed' ? 'stripe' : 'own' });
      case 'came': {
        if (typeof asked.session !== 'string' || !SESSION.test(asked.session)) return no('shape');
        const was = await settle(env, asked.session);
        return was ? reply({ state: was.state, item: was.item, mine: was.hero === (await signedIn(env, request))?.hero }) : no('unknown', 404);
      }
      case 'wished': case 'treat': { // by whoever has the link: a grown-up, who is signed in as nobody
        const token = typeof asked.token === 'string' && TOKEN.test(asked.token) ? asked.token : '', text = token && await slip(`wish ${await seal(token)}`).read();
        if (!text) return no('unknown', 404);
        const { hero: id, item, name } = JSON.parse(text) as Wish;
        if (op === 'treat') return asked.adult === true ? await page(id, item, `${GIFT}?paid={CHECKOUT_SESSION_ID}${zh ? '&zh' : ''}`, `${GIFT}?back${zh ? '&zh' : ''}#${token}`) : no('adult', 403);
        return reply({ item, name: nameText(name, zh ? 'zh-CN' : 'en'), seller: env.SHOP_SELLER === 'managed' ? 'stripe' : 'own', given: (await hero(env, id).owns()).includes(item), sale: (await onSale(env, SOLD)).find((s) => s.item === item) ?? null, contact: env.SHOP_CONTACT ?? '' });
      }
    }

    const me = await signedIn(env, request);
    if (!me) return no('signin', 401);
    const its = hero(env, me.hero), mine = async () => ({ owns: await its.owns(), bought: await its.bought() });
    switch (op) {
      case 'mine':
        for (const open of await its.pending()) await settle(env, open);
        return reply(await mine());
      case 'buy':
        if (!isSold(asked.item)) return no('shape');
        return asked.adult === true ? await page(me.hero, asked.item, '/?bought={CHECKOUT_SESSION_ID}', '/?bought=no') : no('adult', 403);
      case 'wish': {
        if (!isSold(asked.item)) return no('shape');
        if ((await its.owns()).includes(asked.item)) return reply({ owned: true });
        const name = Array.isArray(asked.name) ? asked.name.slice(0, 2).map((n: unknown) => (Number.isInteger(n) ? n as number : 0)) as [number, number] : [0, 0] as [number, number];
        const token = (await seal(`wish ${me.hero} ${asked.item} ${new Date().toISOString().slice(0, 7)}`)).slice(0, 32); // the same link all month, however often it is asked for
        await slip(`wish ${await seal(token)}`).put(JSON.stringify({ hero: me.hero, item: asked.item, name } satisfies Wish), WISH_MS);
        return reply({ token });
      }
      case 'refund': { // who came by a short code gives nothing of theirs away
        if (!await its.proved(me.session)) return no('prove', 403);
        const it = (await its.bought()).find((b) => b.id === asked.session);
        if (it?.state === 'back') return reply(await mine()); // it was given back already, and that answer was lost on the way
        if (it?.state !== 'paid') return no('unknown', 404);
        if (Date.now() > it.until!) return no('late', 410);
        const at = await stripeSession(env, it.id);
        if (at) { await giveBack(env, at); await its.settled(it.id, 'back', at.payment_intent?.id ?? ''); }
        return reply(await mine());
      }
    }
    return no('shape');
  } catch (err) {
    if (!(err instanceof Unheard)) throw err;
    console.error('Stripe', err.message); // a key that may not do this, or Stripe is down: nothing was given, and nothing is lost
    return no('stripe', 502);
  }
}
