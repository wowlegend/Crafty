// worker.ts: the game on Cloudflare (wrangler.jsonc says what is bound). Its files are served by Cloudflare itself, at no cost and
// with no limit; what comes here is the door of a private world, the way round for two friends whose networks shut each other
// out, and the music, which Safari plays only from a server that hands it over in parts.
import { callerAt, createCoopHandler, createLimiter, drawCode, Refusal, sameOrigin } from '../api/_coop/rooms.js';
import type { Op } from './door.ts';
import type { Env } from './env.ts';
import { agentCall } from './agents.ts';
import { DAY_USD, fullAgain, OWN, PRICE } from './budget.ts';
import { agentKey, houseOf, isKeeper, keepHero, read } from './keep.ts';
import { isShut, pay, shut } from './purse.ts';
import { shop, stripeCalls } from './till.ts';
import { wasOpen } from './stripe.ts';
import { WORDS } from '../src/data/countWords.ts';

export { Door } from './door.ts';
export { Hall } from './hall.ts';
export { Hero } from './hero.ts';
export { Day, Pair } from './pair.ts';
export { Slip } from './slip.ts';
export { Tally } from './tally.ts';
export { World } from './world.ts';

const limit = createLimiter(); // this server's memory: an address is neither logged nor kept
/** What an address may ask in a long while of what is kept, and of the music, which a class of children asks for at once. */
const slowly = createLimiter({ capacity: 1200, perSecond: 1 }), music = createLimiter({ capacity: 600, perSecond: 5 });
/** What it says of how far its players came: apart, or a class of children who all begin would shut the doors for each other. */
const counts = createLimiter();
/** What a friend's question to a door costs at most, one that only looks, and what one that wrote does besides; and a call by the relay, whose
 *  place waits awake for it (what is said there, cloud/pair.ts pays). */
const LOOKS = 2 * PRICE.asks, WRITES = 8 * PRICE.rows, DIALS = 6 * PRICE.rows + 4 * PRICE.asks + 12_000 * PRICE.ms;
const callerOf = (request: Request) => callerAt(request.headers.get('cf-connecting-ip') ?? '');

/** The rooms as api/_coop/rooms.js has them, each behind its own door. */
function doors(env: Env, caller: string) {
  const ask = async (code: unknown, op: Op, args: object) => {
    const { payer } = await houseOf(env, caller);
    if (!await pay(env, 'friends', LOOKS, payer)) throw new Refusal('down', 503);
    const named = typeof code === 'string' ? code.slice(0, 16) : '';
    const said = await env.DOORS.get(env.DOORS.idFromName(named)).ask(named, op, args);
    if ('error' in said) throw new Refusal(said.error, said.status);
    if (op !== 'poll' && op !== 'wait') await pay(env, 'friends', WRITES, payer);
    return said.ok;
  };
  return new Proxy({}, { get: (_, op: Op) => async (args: { code?: unknown }) => {
    if (op !== 'open') return ask(args.code, op, args);
    for (let tries = 0; ; tries++) {
      try { return await ask(drawCode(), op, {}); } catch (err) { if (tries === 3) throw err; } // somebody has that code
    }
  } });
}

const PART = /^bytes=(\d+)-(\d*)$/;
/** A file, or the part of it that was asked for. */
async function part(request: Request, env: Env): Promise<Response> {
  const whole = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  const headers = new Headers(whole.headers);
  headers.set('accept-ranges', 'bytes');
  const asked = PART.exec(request.headers.get('range') ?? '');
  if (whole.status !== 200 || !asked) return new Response(whole.body, { status: whole.status, headers });
  const bytes = await whole.arrayBuffer(), from = Number(asked[1]), to = Math.min(asked[2] ? Number(asked[2]) : Infinity, bytes.byteLength - 1);
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes.byteLength}` } });
  headers.set('content-range', `bytes ${from}-${to}/${bytes.byteLength}`);
  headers.set('content-length', String(to - from + 1));
  return new Response(bytes.slice(from, to + 1), { status: 206, headers });
}

/** Till when the open worlds are closed, as the hall last said: asked again after half a minute. */
let closed = { until: 0, at: 0 };
/** While the open worlds are shut: when their people were last told, and that there are none any more. */
let toldShut = 0, emptied = false;
/** What the day has cost, as the hall last said: asked again after half a minute too. */
let used = { at: 0, said: {} };
/** How many said each word to this server since it last told the tally, and the day on which that would hear no more. */
let said: Record<string, number> = {}, telling = false, full = '';
const TELLS_MS = 25_000;
/** A page says how far its player came (src/utils/counts.ts). Heard for half a minute here and then added up, so a rush of people is a row or two. */
async function counted(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const heard = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST' || !sameOrigin(request)) return heard(403);
  if (full === new Date().toISOString().slice(0, 10) || !counts(callerOf(request), 10)) return heard(204);
  const raw = await read(request, 300);
  let words: unknown = null;
  try { words = JSON.parse(raw ?? ''); } catch { /* said below */ }
  if (!Array.isArray(words) || !words.length || words.some((w) => !(WORDS as readonly unknown[]).includes(w))) return heard(400);
  for (const w of new Set(words as string[])) said[w] = (said[w] ?? 0) + 1;
  if (telling) return heard(204);
  telling = true;
  ctx.waitUntil((async () => {
    await new Promise((done) => { setTimeout(done, TELLS_MS); });
    const now = said;
    said = {};
    telling = false;
    try { if (!await env.TALLIES.get(env.TALLIES.idFromName('all')).add(now)) full = new Date().toISOString().slice(0, 10); } catch (err) { console.error('the tally did not hear', err); }
  })());
  return heard(204);
}

/** Into a world open to strangers: the hall says which, and its own object takes the socket. Without a socket it says whether there are any. */
async function world(request: Request, env: Env): Promise<Response> {
  const now = Date.now(), none = (status: number, more = {}) => new Response(null, { status, headers: { 'cache-control': 'no-store', ...more } });
  /** `part`: not the day is over but this household's share of it. */
  const spent = (until: number, part = false) => none(429, { 'retry-after': String(Math.ceil((until - now) / 1000)), ...(part && { 'x-part': 'yes' }), ...villages }), villages = env.VILLAGES === 'yes' && { 'x-villages': 'yes' };
  if (env.OPEN_WORLDS !== 'yes') {
    // Every title asks this, so whoever is inside when they are shut is told within moments. Once nobody is, nobody is asked for more.
    if (!emptied && now - toldShut > 5000) { toldShut = now; emptied = await env.HALLS.get(env.HALLS.idFromName('open')).shut().then((n) => n === 0, () => false); }
    return none(404);
  }
  const url = new URL(request.url), asked = url.searchParams.get('world') ?? '', own = asked === 'own' || OWN.test(asked), hall = env.HALLS.get(env.HALLS.idFromName('open')), over = now - closed.at < 30_000 && closed.until > now;
  if (request.headers.get('upgrade') !== 'websocket') {
    if (url.searchParams.has('used')) { // for who looks after the site, and for whoever asks: this day's dollars by the hall's own count, beside where it stops
      if (!limit(callerOf(request), 2)) return none(429);
      if (now - used.at > 30_000) { const { day, usd } = await hall.bill(); used = { at: now, said: { day, worlds: usd.worlds ?? 0, stop: DAY_USD.worlds, villages: usd.villages ?? 0 } }; }
      return Response.json(used.said, { headers: { 'cache-control': 'no-store' } });
    }
    if (over && !own) return spent(closed.until);
    if (!url.searchParams.has('why') || !limit(callerOf(request), 2)) return none(426, { ...villages });
    if (own && !villages) return none(410); // they are not gone, but closed
    const purse = own ? 'villages' : 'worlds', { payer } = await houseOf(env, callerOf(request)), ok = !isShut(purse) && !isShut(purse, payer) && await pay(env, purse, 2 * PRICE.asks, payer), why = ok ? await hall.why(payer, own ? asked : '') : { until: fullAgain(undefined, now), part: isShut(purse, payer) };
    return why === 'gone' ? none(404) : why ? spent(why.until, why.part) : none(426, { ...villages });
  }
  if (!sameOrigin(new Request(request, { method: 'POST' })) || !limit(callerOf(request), env.CROWD === 'yes' ? 0 : 5)) return none(403);
  if (own ? !villages : over) return own ? none(404) : spent(closed.until);
  const crowd = env.CROWD === 'yes', { house, payer } = await houseOf(env, callerOf(request)), wants = /^open-\d{1,4}$/.exec(asked)?.[0], not = (url.searchParams.get('not') ?? '').split(',').filter((name) => /^open-\d{1,4}$/.test(name)).slice(0, 3);
  if (own ? isShut('villages') || isShut('villages', payer) : isShut('worlds', payer)) return spent(fullAgain(undefined, now), true); // its part of the day is, as the hall said a moment ago
  const place = own ? await hall.own(payer, asked === 'own' ? undefined : asked) : await hall.place({ ...(!crowd && { house, payer }), wants, not });
  if ('none' in place) { // they play alone
    if (place.none !== 'spent') return none(place.none === 'gone' ? 404 : 503);
    if (own) shut('villages', place.all ? '' : payer); else if (place.all) closed = { until: place.until, at: now }; else shut('worlds', payer);
    return spent(place.until);
  }
  url.searchParams.set('world', place.world);
  if (own) url.searchParams.set('link', asked === 'own' ? place.world : asked);
  const on = new Request(url, request);
  on.headers.set('x-house', house);
  on.headers.set('x-payer', payer);
  on.headers.set('x-keeper', await isKeeper(env, request) ? 'yes' : 'no');
  return env.WORLDS.get(env.WORLDS.idFromName(place.world)).fetch(on);
}

export default {
  async fetch(request, env, ctx) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/api/coop') return createCoopHandler({ rooms: doors(env, callerOf(request)), limit, callerOf })(request);
    if (pathname === '/api/relay') {
      const to = searchParams.get('to') ?? '';
      if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426, headers: { 'cache-control': 'no-store' } });
      if (!sameOrigin(new Request(request, { method: 'POST' })) || !/^[\w-]{43}$/.test(to) || !limit(callerOf(request), 4)) return new Response(null, { status: 403 });
      const { payer } = await houseOf(env, callerOf(request)), on = new Request(request);
      if (!await pay(env, 'friends', DIALS, payer)) return new Response(null, { status: 503 });
      on.headers.set('x-payer', payer);
      return env.PAIRS.get(env.PAIRS.idFromName(to)).fetch(on);
    }
    // By the worlds' door, for the rule at Cloudflare's own knows it (scripts/cloud/flood-rules.mjs).
    if (pathname === '/api/world') return searchParams.has('count') ? counted(request, env, ctx) : world(request, env);
    if (pathname === '/api/agent') {
      const origin = request.headers.get('origin');
      if (env.AGENTS !== 'yes' || env.OPEN_WORLDS !== 'yes') return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      if (origin !== null && !sameOrigin(request)) return new Response(null, { status: 403 }); // a program has none: this is somebody's page
      if (origin !== null && request.method === 'POST' && searchParams.has('own')) return agentKey(request, env, limit, callerOf(request));
      return agentCall(request, env, env.CROWD === 'yes' ? () => true : limit, callerOf(request));
    }
    if (pathname === '/api/hero') {
      const free = env.CROWD === 'yes' ? () => true : null;
      // The shop is by this door too: what is bought hangs on a kept hero, and the rules at Cloudflare's own know this door (scripts/cloud/flood-rules.mjs).
      if (searchParams.has('stripe')) return stripeCalls(request, env);
      if (env.HEROES_KEPT !== 'yes' && !wasOpen(env)) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      if (request.method !== 'POST' || !sameOrigin(request)) return new Response(null, { status: 403 });
      return searchParams.has('shop') ? shop(request, env, free ?? limit, callerOf(request)) : keepHero(request, env, free ?? limit, free ?? slowly, callerOf(request));
    }
    if (pathname.startsWith('/music/')) return music(callerOf(request), 1) ? part(request, env) : new Response(null, { status: 429, headers: { 'retry-after': '5' } });
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
