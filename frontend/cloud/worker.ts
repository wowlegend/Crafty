// worker.ts: the game on Cloudflare (wrangler.jsonc says what is bound). Its files are served by Cloudflare itself, at no cost and
// with no limit; what comes here is the door of a private world, the way round for two friends whose networks shut each other
// out, and the music, which Safari plays only from a server that hands it over in parts.
import { callerAt, createCoopHandler, createLimiter, drawCode, Refusal, sameOrigin } from '../api/_coop/rooms.js';
import type { Op } from './door.ts';
import type { Env } from './env.ts';
import { agentCall } from './agents.ts';
import { keepHero, passOf } from './keep.ts';

export { Door } from './door.ts';
export { Hall } from './hall.ts';
export { Hero } from './hero.ts';
export { Day, Pair } from './pair.ts';
export { Slip } from './slip.ts';
export { World } from './world.ts';

const limit = createLimiter(); // this server's memory: an address is neither logged nor kept
const callerOf = (request: Request) => callerAt(request.headers.get('cf-connecting-ip') ?? '');

/** The rooms as api/_coop/rooms.js has them, each behind its own door. */
function doors(env: Env) {
  const ask = async (code: unknown, op: Op, args: object) => {
    const named = typeof code === 'string' ? code.slice(0, 16) : '';
    const said = await env.DOORS.get(env.DOORS.idFromName(named)).ask(named, op, args);
    if ('error' in said) throw new Refusal(said.error, said.status);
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

/** Into a world open to strangers: the hall says which, and its own object takes the socket. */
async function world(request: Request, env: Env): Promise<Response> {
  const none = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (env.OPEN_WORLDS !== 'yes') return none(404);
  if (request.headers.get('upgrade') !== 'websocket') return none(426);
  if (!sameOrigin(new Request(request, { method: 'POST' })) || !limit(callerOf(request), env.CROWD === 'yes' ? 0 : 5)) return none(403);
  const name = await env.HALLS.get(env.HALLS.idFromName('open')).place();
  if (!name) return none(503); // the day is spent, or the house is full: they play alone
  const url = new URL(request.url);
  url.searchParams.set('world', name);
  return env.WORLDS.get(env.WORLDS.idFromName(name)).fetch(new Request(url, request));
}

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/api/coop') return createCoopHandler({ rooms: doors(env), limit, callerOf })(request);
    if (pathname === '/api/relay') {
      const to = searchParams.get('to') ?? '';
      if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426, headers: { 'cache-control': 'no-store' } });
      if (!sameOrigin(new Request(request, { method: 'POST' })) || !/^[\w-]{43}$/.test(to) || !limit(callerOf(request), 4)) return new Response(null, { status: 403 });
      return env.PAIRS.get(env.PAIRS.idFromName(to)).fetch(request);
    }
    if (pathname === '/api/world') return world(request, env);
    if (pathname === '/api/agent') {
      const origin = request.headers.get('origin');
      if (env.AGENTS !== 'yes' || env.OPEN_WORLDS !== 'yes') return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      if (origin !== null && !sameOrigin(request)) return new Response(null, { status: 403 }); // a program has none: this is somebody's page
      return agentCall(request, env, env.CROWD === 'yes' ? () => true : limit, callerOf(request), (key) => passOf(env, key));
    }
    if (pathname === '/api/hero') {
      if (env.HEROES_KEPT !== 'yes') return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      if (request.method !== 'POST' || !sameOrigin(request)) return new Response(null, { status: 403 });
      return keepHero(request, env, env.CROWD === 'yes' ? () => true : limit, callerOf(request));
    }
    if (pathname.startsWith('/music/')) return part(request, env);
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
