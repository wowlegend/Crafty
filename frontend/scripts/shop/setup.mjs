#!/usr/bin/env node
/**
 * setup.mjs: opens the shop, from its owner's own computer. It asks for Stripe's key itself, in a window of its own or in the terminal with nothing shown, and hands it to
 * Cloudflare alone: it stands in no file, no log, no command line and no answer of this script.
 *   node scripts/shop/setup.mjs            all of it, in order; the shop opens only at the end, and only if its owner says so there. Run it again as often as you like.
 *   node scripts/shop/setup.mjs try        only the rehearsal: one whole purchase and its refund with a card that is none, at Stripe's own sandbox
 *   node scripts/shop/setup.mjs open       open it · shut: sell nothing more, and keep what was bought · status: how it stands
 *   node scripts/shop/setup.mjs seller stripe    Stripe is the seller and answers for tax (Managed Payments: switch it on at Stripe first) · seller own
 * docs/superpowers/decisions.d/2027-01-01-the-shop.md says what the owner does before it, and why it is so.
 */
import { execFile, spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)), VERSION = '2025-03-31.basil', WRANGLER = 'wrangler@4.177.0'; // both as the Worker and its checks have them
/** What is made at Stripe, under ids of ours, so that a second run finds it and makes no second one. */
const PACK = { id: 'the_last_fire_founder', key: 'founder', amount: 1999, currency: 'usd', name: 'The Last Fire: the Founder’s Pack', tax: 'txcd_10201000' };
const EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed'];
/** What the key may do. Stripe's page takes each of these words in its search field. */
const MAY = ['checkout_session_write', 'charge_write', 'payment_intent_read', 'dispute_read', 'product_write', 'plan_write', 'webhook_write'];
const KEYS = 'https://dashboard.stripe.com/apikeys';

/** Why it stopped, in words for whoever runs it. */
export class Stop extends Error {}
/** Anything that looks like a secret is taken out of what is said, whoever says it. */
export const clean = (text) => String(text).replaceAll(/\b(?:[rs]k_(?:live|test)_|whsec_)\w+/g, '(a key)');

/** Stripe, asked with `key`. */
export function stripeWith(key, at = 'https://api.stripe.com') {
  const flat = (v, name, out) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flat(x, name ? `${name}[${k}]` : k, out); else if (v !== undefined) out.append(name, String(v)); return out; };
  return async (method, path, fields = {}) => {
    const body = flat(fields, '', new URLSearchParams()), get = method !== 'POST';
    const res = await fetch(`${at}/v1/${path}${get && body.size ? `?${body}` : ''}`, { method, headers: { authorization: `Bearer ${key}`, 'stripe-version': VERSION }, ...(!get && { body }), signal: AbortSignal.timeout(20_000) })
      .catch(() => { throw new Stop('Stripe was not reached. Is this computer online?'); });
    const said = await res.json().catch(() => ({}));
    if (res.ok) return said;
    if (res.status === 404 && get) return null;
    const why = clean(said.error?.message ?? res.status);
    if (res.status === 401) throw new Stop('Stripe does not know that key. Was all of it copied?');
    if (res.status === 403) throw new Stop(`The key may not do this yet: ${why}\nOpen ${KEYS}, press the three dots beside the key, Edit key, and allow these: ${MAY.join(', ')}`);
    throw new Stop(`Stripe said no to ${path}: ${why}`);
  };
}

/** What else the account sells: one that sells other things is most likely another business's. */
export const othersOf = async (stripe) => (await stripe('GET', 'products', { limit: 20, active: true })).data.filter((p) => p.id !== PACK.id).map((p) => clean(p.name));
/** The pack and its price, made once. */
export async function makePack(stripe, at, say) {
  const there = await stripe('GET', `products/${PACK.id}`), what = { name: PACK.name, tax_code: PACK.tax, description: 'An ember cape, a crowned lantern, your hero’s name on the village wall, and a storybook of your own hero’s journey. Paid once.', images: [`${at}/brand/gift.webp`] };
  await stripe('POST', there ? `products/${PACK.id}` : 'products', there ? what : { id: PACK.id, ...what });
  const now = (await stripe('GET', 'prices', { lookup_keys: [PACK.key], active: true })).data[0];
  if (now?.unit_amount !== PACK.amount || now.currency !== PACK.currency) await stripe('POST', 'prices', { product: PACK.id, unit_amount: PACK.amount, currency: PACK.currency, lookup_key: PACK.key, transfer_lookup_key: true });
  say('The Founder’s Pack is at Stripe, for $19.99.');
}
/** Where Stripe tells the game of payments. Its secret is shown once, when it is made, so one that is there already is made anew. */
export async function makeHook(stripe, at, say) {
  const url = `${at}/api/hero?stripe`;
  for (const old of (await stripe('GET', 'webhook_endpoints', { limit: 100 })).data) if (old.url === url) await stripe('DELETE', `webhook_endpoints/${old.id}`);
  const { secret } = await stripe('POST', 'webhook_endpoints', { url, enabled_events: EVENTS, api_version: VERSION, description: 'The Last Fire: payments, refunds and disputes' });
  say(`Stripe tells the game of every payment, at ${url}.`);
  return secret;
}
/** A payment page of the real shop, closed again before anybody could pay on it: the account can take money, and the key may ask for it. */
export async function makePage(stripe, at, managed) {
  const price = (await stripe('GET', 'prices', { lookup_keys: [PACK.key], active: true })).data[0];
  const page = await stripe('POST', 'checkout/sessions', { mode: 'payment', line_items: [{ price: price.id, quantity: 1 }], success_url: `${at}/`, cancel_url: `${at}/`, expires_at: Math.floor(Date.now() / 1000) + 3600, ...(managed && { managed_payments: { enabled: true } }) });
  await stripe('POST', `checkout/sessions/${page.id}/expire`);
  return page.id;
}
/** Stripe's own word, said as Stripe would: the game answers it only with the right secret, and then asks Stripe with the key it was given. */
export async function heard(at, secret, page, tries = 24, wait = 5000) {
  for (let i = 0; i < tries; i++) {
    const raw = JSON.stringify({ type: 'checkout.session.expired', data: { object: { object: 'checkout.session', id: page } } }), now = Math.floor(Date.now() / 1000);
    const res = await fetch(`${at}/api/hero?stripe`, { method: 'POST', body: raw, headers: { 'stripe-signature': `t=${now},v1=${createHmac('sha256', secret).update(`${now}.${raw}`).digest('hex')}` } }).catch(() => null);
    if (res?.status === 200) return true;
    await new Promise((ok) => { setTimeout(ok, wait); });
  }
  return false;
}

/** All of it. `io` is who it talks with: a window or a terminal, Cloudflare, and a browser. */
export async function setUp(io, { at, api, rehearse: rehearsal = rehearse } = {}) {
  io.say(`This sets up the shop of ${at}. Nothing is sold before the last question, and you can stop at any time.`);
  if (!await io.sure(`Will the game stay at ${at}?\n\nA saved hero opens only at the address it was saved at, so buy and connect the game’s own address first, if it is to have one.`, 'It stays', 'I move it first')) throw new Stop('Then connect the address first, and run this again. Nothing was changed.');

  const pretend = await io.secret('First a rehearsal, with no money in it. Paste the SANDBOX’s secret key (it begins with sk_test_), or leave this empty to skip it.\n\nIt is at dashboard.stripe.com/test/apikeys');
  if (pretend) await rehearsal(io, pretend, { api }); else io.say('No rehearsal this time.');

  const key = await io.secret(`Now the real key. At ${KEYS.slice(8)}: Create secret key, custom permissions, and allow these seven:\n\n${MAY.join('\n')}\n\nThen paste it here (it begins with rk_live_).`);
  if (!key) throw new Stop('No key, so nothing was changed. Run this again when you have it.');
  if (/^sk_live_/.test(key)) throw new Stop('That key may do everything in your account. Please make one that may do only the seven things (it begins with rk_live_). Nothing was changed.');
  if (!/^rk_live_\w{20,}$/.test(key)) throw new Stop('That is not a real key of a shop: it begins with rk_live_. Nothing was changed.');
  const contact = (await io.line('Where may a buyer write with a question? An e-mail address. It is shown in the shop.')).trim();
  if (!/^\S+@\S+\.\S+$|^https:\/\/\S+$/.test(contact)) throw new Stop('A buyer has to be able to ask somebody: an e-mail address, or a page that begins with https://. Nothing was changed.');
  const stripe = stripeWith(key, api), others = await othersOf(stripe);
  if (others.length && !await io.sure(`This Stripe account sells other things too: ${others.slice(0, 5).join(', ')}.\n\nThe game was to have an account of its own. Go on with this one?`, 'Go on', 'Stop')) throw new Stop('Stopped. Nothing was changed.');
  await makePack(stripe, at, io.say);
  const page = await makePage(stripe, at, false), can = await makePage(stripe, at, true).then(() => true, () => false);
  const managed = can && await io.sure('Managed Payments is switched on in this account. Shall Stripe be the seller?\n\nIt then works out and pays the taxes, answers buyers and handles disputes, and keeps a larger share of each sale.', 'Stripe sells', 'I sell');
  const secret = await makeHook(stripe, at, io.say);
  await io.put({ STRIPE_KEY: key, STRIPE_HOOK: secret, SHOP_CONTACT: contact, SHOP_SELLER: managed ? 'managed' : 'own' });
  io.say('Cloudflare has the key. Asking the game whether it can use it, which takes up to two minutes.');
  if (!await heard(at, secret, page, io.tries, io.wait)) throw new Stop(`The game at ${at} does not answer with the new key yet. Is the version with the shop live? Then run this again. The shop is not open.`);
  io.say('The game reaches Stripe with your key, and believes only what Stripe itself signed.');
  return openIt(io, at);
}
export async function openIt(io, at) {
  if (!await io.sure(`All is ready. Open the shop at ${at} for everybody now?\n\nReal cards are charged from then on.`, 'Open the shop', 'Not yet')) { io.say('It stays shut. To open it: node scripts/shop/setup.mjs open'); return false; }
  await io.put({ SHOP: 'yes' });
  for (let i = 0; i < io.tries; i++) { if ((await saleAt(at)).items?.length) { io.say(`The shop is open: ${at}/?shop\nTo shut it again: node scripts/shop/setup.mjs shut`); return true; } await new Promise((ok) => { setTimeout(ok, io.wait); }); }
  throw new Stop('The shop was told to open and does not answer yet. See how it stands in a minute: node scripts/shop/setup.mjs status');
}
const saleAt = async (at) => { const res = await fetch(`${at}/api/hero?shop`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at }, body: '{"op":"sale"}' }).catch(() => null); return { status: res?.status ?? 0, ...(await res?.json().catch(() => ({}))) }; };

/** One whole purchase and its refund with the game's own till (cloud/till.ts) on this computer and Stripe's sandbox: the real page, and a card that is none. */
export async function rehearse(io, key, { api, port = 8798, minutes = 15 } = {}) {
  if (!/^[rs]k_test_\w{10,}$/.test(key)) throw new Stop('That is not a sandbox’s key: it begins with sk_test_. Nothing was changed.');
  const at = `http://localhost:${port}`, stripe = stripeWith(key, api);
  await makePack(stripe, 'https://crafty.neondrop.gg', () => {});
  const { site } = await import('./stand.mjs'), { device } = await import('../cloud/passkey.mjs'), s = await site({ HEROES_KEPT: 'yes', SHOP: 'yes', STRIPE_KEY: key, ...(api && { STRIPE_AT: api }) }, at);
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    if (!req.url.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<title>The rehearsal</title><p style="font:20px system-ui;margin:3em">Thank you. You can close this page and look at the setup again.</p>'); return; }
    const said = await s.ask(req.url, { method: req.method, headers: req.headers, ...(chunks.length && { body: Buffer.concat(chunks) }) });
    res.writeHead(said.status, [...said.headers].flat()); res.end(Buffer.from(await said.arrayBuffer()));
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  try {
    const d = device(at), till = async (op, args = {}) => (await fetch(`${at}/api/hero?shop`, { method: 'POST', headers: { origin: at, cookie: d.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ op, ...args }) })).json();
    await d.make();
    const { url } = await till('buy', { item: PACK.key, adult: true });
    if (!url) throw new Stop('The rehearsal got no payment page from Stripe. Nothing was changed at the real shop.');
    io.say('A page of Stripe’s opens now. Pay there with the card 4242 4242 4242 4242, any date to come and any three digits. It is no real card, and no money moves.');
    io.open(url);
    const from = Date.now();
    let has = [];
    while (!has.owns?.length) { if (Date.now() - from > minutes * 60_000) throw new Stop('Nobody paid on the page, so the rehearsal ends here. Nothing was changed at the real shop.'); await new Promise((ok) => { setTimeout(ok, io.wait && Math.min(io.wait, 3000)); }); has = await till('mine'); }
    io.say('Paid, and the hero has the pack.');
    if (!(await till('buy', { item: PACK.key, adult: true })).owned) throw new Stop('The pack could be bought a second time: please tell Claude. Nothing was changed at the real shop.');
    if ((await till('refund', { session: has.bought[0].id })).owns?.length !== 0) throw new Stop('The refund did not take the pack back: please tell Claude. Nothing was changed at the real shop.');
    io.say('Given back: the money is on its way and the pack is gone, and the hero stays. The rehearsal went well.');
  } finally { server.close(); server.closeAllConnections?.(); }
}

/* ---------- this computer ---------- */
const mac = process.platform === 'darwin', window_ = mac && !process.stdin.isTTY; // with no terminal to type in (an AI runs it), it asks in a window, which that AI does not see
const script = (source, args) => new Promise((ok, no) => { execFile('osascript', ['-e', source, ...args], { maxBuffer: 1e6 }, (err, out) => { if (err) no(new Stop('Stopped. Nothing more was changed.')); else ok(out.replace(/\n$/, '')); }); });
const ask = (question, hidden) => new Promise((ok) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question(`\n${question}\n> `, (said) => { rl.close(); if (hidden) process.stdout.write('\n'); ok(said.trim()); });
  if (hidden) rl._writeToOutput = () => {}; // not a letter of it is shown
});
const wrangler = (args, input) => new Promise((ok, no) => {
  const run = spawn('npx', ['--yes', WRANGLER, ...args], { cwd: ROOT, stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_WRITE_LOGS: 'false', WRANGLER_LOG_SANITIZE: 'true' } });
  let out = '', err = '';
  run.stdout.on('data', (d) => { out += d; if (args[0] === 'login') process.stdout.write(d); }); run.stderr.on('data', (d) => { err += d; });
  run.on('error', () => no(new Stop('npx was not found: Node is needed (nodejs.org).')));
  run.on('close', (code) => { if (code) no(new Stop(`Cloudflare said no: ${clean(err || out).trim().split('\n').slice(-6).join('\n')}`)); else ok(out); });
  if (input !== undefined) run.stdin.end(input);
});
const WORDS = 'on run argv\nset r to display dialog (item 1 of argv) default answer "" with title "The Last Fire: the shop" buttons {"Stop", "OK"} default button "OK" cancel button "Stop"';
const computer = {
  tries: 24, wait: 5000,
  say: (text) => console.log(`\n${clean(text)}`),
  secret: (question) => (window_ ? script(`${WORDS} with hidden answer\nreturn text returned of r\nend run`, [question]).then((s) => s.trim()) : ask(question, true)),
  line: (question) => (window_ ? script(`${WORDS}\nreturn text returned of r\nend run`, [question]) : ask(question, false)),
  sure: async (question, yes, no) => (window_ ? await script('on run argv\nset r to display dialog (item 1 of argv) with title "The Last Fire: the shop" buttons {item 3 of argv, item 2 of argv} default button (item 3 of argv)\nreturn button returned of r\nend run', [question, yes, no]) === yes
    : (await ask(`${question}\nType "${yes.toLowerCase()}" for yes, anything else for: ${no}.`, false)).toLowerCase() === yes.toLowerCase()),
  open: (url) => { if (mac) execFile('open', [url], () => {}); else console.log(url); },
  /** Secrets go in by stdin, so that no list of running programs shows them. */
  put: (secrets) => wrangler(['secret', 'bulk', '--name', 'crafty'], JSON.stringify(secrets)),
  kept: async () => JSON.parse(await wrangler(['secret', 'list', '--name', 'crafty', '--format', 'json'])).map((s) => s.name),
};
async function signedIn() { if (/not authenticated|not logged in/i.test(await wrangler(['whoami']).catch((e) => e.message))) { computer.say('Cloudflare asks in your browser whether this computer may change the game’s settings.'); await wrangler(['login']); } }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what = 'all', how] = process.argv.slice(2), at = `https://${/"pattern":\s*"([^"]+)"/.exec(readFileSync(`${ROOT}wrangler.jsonc`, 'utf8'))[1]}`;
  try {
    if (!mac && !process.stdin.isTTY && what !== 'status') throw new Stop('Run this in a terminal of your own: it asks for a key, which nobody else should see.');
    if (what === 'status') { const sale = await saleAt(at); computer.say(sale.status === 404 ? `${at} has no shop open, and never had.` : sale.items?.length ? `The shop of ${at} is open. The pack costs ${sale.items[0].amount / 100} ${sale.items[0].currency.toUpperCase()}, and ${sale.seller === 'stripe' ? 'Stripe' : 'the account’s owner'} is the seller.` : sale.status === 200 ? `The shop of ${at} is shut. What was bought stays.` : `${at} did not answer (${sale.status}).`); }
    else if (what === 'try') await rehearse(computer, await computer.secret('Paste the SANDBOX’s secret key (it begins with sk_test_). It is at dashboard.stripe.com/test/apikeys'));
    else {
      await signedIn();
      if (what === 'all') await setUp(computer, { at });
      else if (what === 'open') { if (!(await computer.kept()).includes('STRIPE_KEY')) throw new Stop('The shop has no key yet: node scripts/shop/setup.mjs'); await openIt(computer, at); }
      else if (what === 'shut') { await computer.put({ SHOP: 'shut' }); computer.say('The shop sells nothing more. What was bought stays, and can still be given back.'); }
      else if (what === 'seller' && ['stripe', 'own'].includes(how)) { await computer.put({ SHOP_SELLER: how === 'stripe' ? 'managed' : 'own' }); computer.say(how === 'stripe' ? 'Stripe is the seller from the next payment on, if Managed Payments is switched on at dashboard.stripe.com/settings/managed-payments. Press Buy once in the game and look whether Stripe’s page opens.' : 'The owner of the account is the seller.'); }
      else throw new Stop('It knows: try, open, shut, status, seller stripe, seller own; or nothing, for all of it.');
    }
  } catch (err) { console.error(`\n${clean(err instanceof Stop ? err.message : err.stack)}`); process.exitCode = 1; }
}
