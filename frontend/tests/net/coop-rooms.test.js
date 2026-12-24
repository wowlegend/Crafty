import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_SHAPE, LOANS_A_DAY, LOANS_EACH, LOAN_TTL, STUN_SERVERS, cloudflareTurn, createCoopHandler, createLimiter, createRooms } from '../../api/_coop/rooms.js';

const OFFER = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n';
const ANSWER = 'v=0\r\no=- 3 4 IN IP4 127.0.0.1\r\ns=-\r\n';
const NAME = { first: 3, second: 40, colour: 5 };
const MINUTE = 60_000;

/** A store whose reads show a write (or a delete) only `lag` ms after it was made. */
function laggingStore(lag = 0) {
  const history = new Map();
  const put = (key, value, ttl) => {
    const past = history.get(key) ?? [];
    past.push({ json: JSON.stringify(value), from: Date.now() + lag, until: Date.now() + ttl * 1000 });
    history.set(key, past);
  };
  return {
    writes: 0,
    async get(key) {
      const shown = (history.get(key) ?? []).filter((v) => v.from <= Date.now()).at(-1);
      return shown && shown.until > Date.now() ? JSON.parse(shown.json) : null;
    },
    async set(key, value, ttl) { this.writes += 1; put(key, value, ttl); },
    async delete(key) { put(key, null, 1e6); },
  };
}

// The clock goes on only while the service waits on it. Hashing ends on a real thread, and time that passed meanwhile would
// be longer the busier the machine is: enough of it closes the room under the test.
const realTurn = setImmediate;
async function run(promise) {
  let done = false;
  const settled = Promise.resolve(promise).finally(() => { done = true; });
  settled.catch(() => {});
  while (!done) {
    await new Promise((next) => { realTurn(next); });
    if (!done && vi.getTimerCount()) await vi.advanceTimersByTimeAsync(5);
  }
  return settled;
}

function service({ lag = 0, limit = () => true, ...deps } = {}) {
  const store = deps.store ?? laggingStore(lag);
  const handle = createCoopHandler({ rooms: createRooms({ ...deps, store }), limit });
  const send = async (body, { origin = 'https://game.test', ...init } = {}) => {
    const res = await run(handle(new Request('https://game.test/api/coop', {
      method: 'POST',
      headers: { ...(origin && { origin }), host: 'game.test', ...init.headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })));
    return { status: res.status, headers: res.headers, ...await run(res.json()) };
  };
  return { store, handle, send };
}

beforeEach(() => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 23), toFake: ['setTimeout', 'clearTimeout', 'Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe.each([['at once', 0], ['400 ms late', 400]])('with a store that shows writes %s', (_, lag) => {
  it('takes a friend from the code to the answer', async () => {
    const { send } = service({ lag });
    const { code, secret } = await send({ op: 'open' });
    expect(code).toMatch(CODE_SHAPE);
    expect((await send({ op: 'poll', code, secret })).knocks).toEqual([]);

    const { ticket } = await send({ op: 'knock', code, name: NAME, offer: OFFER });
    expect((await send({ op: 'wait', ...ticket })).state).toBe('waiting');

    const { knocks: [k] } = await send({ op: 'poll', code, secret });
    expect(k).toEqual({ slot: ticket.slot, id: ticket.id, name: NAME, offer: OFFER, again: null });
    expect((await send({ op: 'answer', code, secret, slot: k.slot, id: k.id, sdp: ANSWER })).status).toBe(200);

    await vi.advanceTimersByTimeAsync(lag);
    expect(await send({ op: 'wait', ...ticket })).toMatchObject({ state: 'answer', sdp: ANSWER });
    // A reply lost on the way can be asked for again.
    expect(await send({ op: 'wait', ...ticket })).toMatchObject({ state: 'answer', sdp: ANSWER });
    expect((await send({ op: 'poll', code, secret })).knocks).toEqual([]);
  });

  it('seats friends who knock at the same moment, even when they pick the same place', async () => {
    // One byte is drawn to pick a place: always the first free one, so every knock collides with the others.
    const random = (n) => (n === 1 ? new Uint8Array(1) : crypto.getRandomValues(new Uint8Array(n)));
    const { send } = service({ lag, random });
    const { code, secret } = await send({ op: 'open' });
    const [a, b] = await Promise.all([1, 2].map((first) => send({ op: 'knock', code, name: { ...NAME, first }, offer: OFFER })));
    expect(a.ticket.slot).not.toBe(b.ticket.slot);
    await vi.advanceTimersByTimeAsync(lag);
    const { knocks } = await send({ op: 'poll', code, secret });
    expect(knocks.map((k) => k.id).sort()).toEqual([a.ticket.id, b.ticket.id].sort());

    for (const k of knocks) await send({ op: 'answer', code, secret, slot: k.slot, id: k.id, sdp: `${ANSWER}a=${k.name.first}\r\n` });
    await vi.advanceTimersByTimeAsync(lag);
    expect((await send({ op: 'wait', ...a.ticket })).sdp).toContain('a=1');
    expect((await send({ op: 'wait', ...b.ticket })).sdp).toContain('a=2');
  });
});

describe('the door', () => {
  async function opened(deps) {
    const s = service(deps);
    const { code, secret } = await s.send({ op: 'open' });
    return { ...s, code, secret, knock: () => s.send({ op: 'knock', code, name: NAME, offer: OFFER }) };
  }

  it('tells a friend they were turned away, and frees the place', async () => {
    const { send, code, secret, knock } = await opened();
    const tickets = [(await knock()).ticket, (await knock()).ticket, (await knock()).ticket];
    expect(await knock()).toMatchObject({ status: 409, error: 'full' });
    await send({ op: 'answer', code, secret, slot: tickets[1].slot, id: tickets[1].id, sdp: null });
    expect((await send({ op: 'wait', ...tickets[1] })).state).toBe('refused');
    expect((await send({ op: 'wait', ...tickets[0] })).state).toBe('waiting');
    expect((await knock()).status).toBe(200);
  });

  it('says when it was only for want of room, and which browser knocks, by the mark it gave', async () => {
    const { send, code, secret } = await opened();
    const who = 'a1b2c3d4e5f6a7b8';
    const { ticket } = await send({ op: 'knock', code, name: NAME, offer: OFFER, who });
    expect((await send({ op: 'poll', code, secret })).knocks[0].who).toBe(who);
    await send({ op: 'answer', code, secret, slot: ticket.slot, id: ticket.id, sdp: null, why: 'full' });
    expect(await send({ op: 'wait', ...ticket })).toMatchObject({ state: 'refused', why: 'full' });
  });

  it('frees the place of a friend who goes away, for nobody but them', async () => {
    const { send, code, secret, knock } = await opened();
    const [{ ticket: a }, { ticket: b }] = [await knock(), await knock()];
    await send({ op: 'leave', ...a, id: b.id });
    expect((await send({ op: 'poll', code, secret })).knocks).toHaveLength(2);
    await send({ op: 'leave', ...a });
    expect((await send({ op: 'poll', code, secret })).knocks.map((k) => k.id)).toEqual([b.id]);
  });

  it('forgets a knock after two minutes', async () => {
    const { send, code, secret, knock } = await opened();
    const { ticket } = await knock();
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect((await send({ op: 'wait', ...ticket })).state).toBe('gone');
    expect((await send({ op: 'poll', code, secret })).knocks).toEqual([]);
    expect(await send({ op: 'answer', code, secret, slot: ticket.slot, id: ticket.id, sdp: ANSWER })).toMatchObject({ status: 404, error: 'gone' });
  });

  it('closes ten minutes after the last renewal, and at once when the host leaves', async () => {
    const { send, store, code, secret, knock } = await opened();
    const before = store.writes;
    await send({ op: 'renew', code, secret });
    expect(store.writes).toBe(before);
    await vi.advanceTimersByTimeAsync(8 * MINUTE);
    await send({ op: 'renew', code, secret });
    await vi.advanceTimersByTimeAsync(8 * MINUTE);
    const { ticket } = await knock();
    expect(ticket).toBeTruthy();
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect(await knock()).toMatchObject({ status: 404, error: 'gone' });

    const next = await opened();
    const waiting = await next.knock();
    await next.send({ op: 'close', code: next.code, secret: next.secret });
    expect((await next.send({ op: 'wait', ...waiting.ticket })).state).toBe('gone');
    expect((await next.knock()).status).toBe(404);
  });

  it('answers a wrong secret exactly as it answers a room that never was', async () => {
    const { send, code, secret } = await opened();
    const guess = 'A'.repeat(32);
    const strip = ({ status, error }) => ({ status, error });
    for (const op of ['poll', 'renew', 'close']) {
      const wrong = await send({ op, code, secret: guess });
      expect(strip(wrong)).toEqual({ status: 404, error: 'gone' });
      expect(strip(await send({ op, code: 'CCCCCC', secret: guess }))).toEqual(strip(wrong));
      expect(strip(await send({ op, code }))).toEqual(strip(wrong));
    }
    expect((await send({ op: 'poll', code, secret })).status).toBe(200);
  });

  it('keeps no secret in the store', async () => {
    const store = laggingStore();
    const saved = [];
    const set = store.set;
    store.set = function record(key, value, ttl) { saved.push(JSON.stringify([key, value])); return set.call(this, key, value, ttl); };
    const { secret } = await opened({ store });
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.join()).not.toContain(secret);
  });

  it('says so when the store keeps nothing, before a code is handed out', async () => {
    const quiet = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { send } = service({ store: { get: async () => null, set: async () => {}, delete: async () => {} } });
    expect(await send({ op: 'open' })).toMatchObject({ status: 503, error: 'down' });
    quiet.mockRestore();
  });

  it('draws codes that spell nothing', async () => {
    const { send } = service();
    for (let i = 0; i < 40; i++) expect((await send({ op: 'open' })).code).not.toMatch(/[A-Z]{3}|[AEIOU01]/);
  });

  it('refuses what a browser of ours would not send', async () => {
    const { send, code } = await opened();
    const knock = (over) => send({ op: 'knock', code, name: NAME, offer: OFFER, ...over });
    const bodies = [
      knock({ offer: 'hello' }), knock({ offer: `${OFFER}\u0000` }), knock({ offer: OFFER + 'a'.repeat(8192) }), knock({ offer: { v: 0 } }),
      knock({ who: 'me' }), send({ op: 'answer', code, secret: 'x', slot: 0, id: 'a'.repeat(16), sdp: null, why: 'you smell' }), send({ op: 'leave', code, slot: 0, id: 'x' }),
      knock({ name: 'Bob' }), knock({ name: null }), knock({ name: { ...NAME, said: 'hi' } }), knock({ name: { ...NAME, first: 1.5 } }), knock({ name: { ...NAME, second: -1 } }),
      send('not json'), send('null'), send({}), send({ op: 'constructor' }), send({ op: 'wait', code, slot: 3, id: 'x', at: 0 }),
    ];
    for (const sent of bodies) expect(await sent).toMatchObject({ status: 400, error: 'bad' });
    for (const other of ['cdfhjk', 'CDFHJ', 'CDFHJKM', '../CDF', 7, null]) expect((await knock({ code: other })).status).toBe(404);
    expect((await send(JSON.stringify({ op: 'open', pad: 'x'.repeat(12288) }))).status).toBe(413);
  });
});

describe('the HTTP face', () => {
  it('serves only this site, and only GET and POST', async () => {
    const { send, handle } = service();
    expect((await send({ op: 'open' }, { origin: 'https://elsewhere.test' })).status).toBe(403);
    expect((await send({ op: 'open' }, { origin: null })).status).toBe(403);
    expect((await handle(new Request('https://game.test/api/coop', { method: 'DELETE' }))).status).toBe(405);
    const got = await handle(new Request('https://game.test/api/coop'));
    expect(got.headers.get('cache-control')).toBe('no-store');
    expect(await got.json()).toEqual({ iceServers: STUN_SERVERS });
  });

  it('caps a body that does not say how long it is', async () => {
    const { handle } = service();
    let sent = 0;
    const body = new ReadableStream({ pull(c) { sent += 1; c.enqueue(new Uint8Array(4096)); } });
    const res = await run(handle(new Request('https://game.test/api/coop', { method: 'POST', headers: { origin: 'https://game.test' }, body, duplex: 'half' })));
    expect(res.status).toBe(413);
    expect(sent).toBeLessThan(8);
  });

  it('slows one caller without slowing another, and lets them back in', async () => {
    let caller = 'a';
    const limit = createLimiter({ capacity: 25, perSecond: 1 });
    const { send } = service({ limit: (_, cost) => limit(caller, cost) });
    await send({ op: 'open' });
    await send({ op: 'open' });
    expect(await send({ op: 'open' })).toMatchObject({ status: 429, error: 'slow' });
    caller = 'b';
    expect((await send({ op: 'open' })).status).toBe(200);
    caller = 'a';
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await send({ op: 'open' })).status).toBe(200);
  });

  it('lets a host poll and a friend wait every two seconds from one address', () => {
    const limit = createLimiter();
    limit('home', 10);
    limit('home', 5);
    for (let s = 0; s < 600; s += 2) {
      vi.setSystemTime(Date.now() + 2000);
      expect(limit('home', 1) && limit('home', 1) && limit('home', 1)).toBe(true);
    }
  });
});

describe('the relay', () => {
  const env = { TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'token' };
  const lent = { iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp'], username: 'u', credential: 'c' },
  ] };

  const relay = { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' };
  /** A friend who knocked at a new world and was answered: { code, id }. */
  async function letIn(send, sdp = ANSWER) {
    const { code, secret } = await send({ op: 'open' });
    const { ticket } = await send({ op: 'knock', code, name: NAME, offer: OFFER });
    await send({ op: 'answer', code, secret, slot: ticket.slot, id: ticket.id, sdp });
    return { code, secret, id: ticket.id };
  }

  it('is lent to a friend who was let in, once for the two of them, and to nobody else', async () => {
    const fetchFn = vi.fn(async () => Response.json(lent, { status: 201 }));
    const { send } = service({ mintTurn: cloudflareTurn(env, fetchFn) });
    const { code, id } = await letIn(send);
    const refused = await letIn(send, null);
    expect(await send({ op: 'ice', code })).toMatchObject({ iceServers: STUN_SERVERS, relay: 'none' });
    expect((await send({ op: 'ice', ...refused })).status).toBe(404);
    expect((await send({ op: 'ice', code, id: 'x'.repeat(16) })).status).toBe(404);
    expect((await send({ op: 'ice', code: 'CCCCCC', id })).status).toBe(404);
    expect(fetchFn).not.toHaveBeenCalled();

    for (let i = 0; i < 2; i++) expect(await send({ op: 'ice', code, id })).toMatchObject({ iceServers: [...STUN_SERVERS, relay], relay: 'lent' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ ttl: LOAN_TTL });
  });

  const from = (ip) => ({ headers: { 'x-real-ip': ip } });
  it('is lent so often a day and no more, on every instance, to all who ask at once, and again the next day', async () => {
    const fetchFn = vi.fn(async () => Response.json(lent, { status: 201 }));
    const store = laggingStore();
    const one = service({ store, mintTurn: cloudflareTurn(env, fetchFn) }), two = service({ store, mintTurn: cloudflareTurn(env, fetchFn) });
    let homes = 0;
    const comes = async ({ send }) => { const { code, id } = await letIn(send), ip = `192.0.2.${homes += 1}`; return async () => (await send({ op: 'ice', code, id }, from(ip))).relay; };
    const ask = async (server) => (await comes(server))();
    const crowd = [];
    for (let i = 0; i < LOANS_A_DAY - 5; i++) crowd.push(await comes(i % 2 ? one : two));
    await Promise.all(crowd.map((asks) => asks()));
    for (let i = 0; i < 6; i++) await ask(i % 2 ? one : two);
    expect([await ask(one), await ask(two)]).toEqual(['spent', 'spent']);
    expect(fetchFn).toHaveBeenCalledTimes(LOANS_A_DAY);
    vi.setSystemTime(Date.now() + 86400_000);
    expect(await ask(one)).toBe('lent');
    // The free month, with room to spare: all the game can send to both, for as long as every loan lasts.
    const gigabytes = (31 * LOANS_A_DAY * LOAN_TTL * 2 * 30_000) / 1e9;
    expect(gigabytes).toBeLessThan(610);
  });

  it('is lent to one address a few times a day, however many it says it is, and who comes back has theirs again', async () => {
    const fetchFn = vi.fn(async () => Response.json(lent, { status: 201 }));
    const { send } = service({ mintTurn: cloudflareTurn(env, fetchFn) });
    const crowd = [];
    for (let i = 0; i < 8; i++) crowd.push(await letIn(send));
    await Promise.all(crowd.map(({ code, id }, i) => send({ op: 'ice', code, id }, from(`2001:db8:0:7::${i}`))));
    expect(fetchFn).toHaveBeenCalledTimes(LOANS_EACH);
    const ask = async (ip) => { const { code, id } = await letIn(send); return (await send({ op: 'ice', code, id }, from(ip))).relay; };
    expect(await ask('2001:db8::7:0:0:0:1')).toBe('lent');
    expect(fetchFn, 'the one it had').toHaveBeenCalledTimes(LOANS_EACH);
    vi.setSystemTime(Date.now() + LOAN_TTL * 1000);
    expect([await ask('2001:db8:0:7::1'), await ask('2001:db8:0:8::1'), await ask('192.0.2.1')]).toEqual(['spent', 'lent', 'lent']);
  });

  it('is not lent when the count cannot be kept', async () => {
    const fetchFn = vi.fn(async () => Response.json(lent, { status: 201 }));
    const store = laggingStore();
    const set = store.set.bind(store);
    store.set = async (key, ...rest) => { if (!key.startsWith('loans:')) await set(key, ...rest); };
    const { send } = service({ store, mintTurn: cloudflareTurn(env, fetchFn) });
    const { code, id } = await letIn(send);
    expect((await send({ op: 'ice', code, id })).relay).toBe('spent');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('is said to be missing when it is not set up or Cloudflare will not give it', async () => {
    expect(cloudflareTurn({})).toBe(null);
    for (const [mintTurn, why] of [[null, 'none'], [cloudflareTurn(env, async () => new Response('no', { status: 500 })), 'down']]) {
      const { send } = service({ mintTurn });
      const { code, id } = await letIn(send);
      expect(await send({ op: 'ice', code, id })).toMatchObject({ status: 200, iceServers: STUN_SERVERS, relay: why });
    }
  });

  it('a friend who comes back by it says which knock was theirs', async () => {
    const { send } = service();
    const { code, secret, id } = await letIn(send);
    expect((await send({ op: 'knock', code, name: NAME, offer: OFFER, again: 'no id' })).status).toBe(400);
    await send({ op: 'knock', code, name: NAME, offer: OFFER, again: id });
    expect((await send({ op: 'poll', code, secret })).knocks).toMatchObject([{ again: id }]);
  });
});
