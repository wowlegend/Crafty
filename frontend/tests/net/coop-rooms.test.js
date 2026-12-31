import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_SHAPE, MAX_FRIENDS, SHARES_A_DAY, SHARES_EACH, SHARE_BYTES, SHARE_MS, STUN_SERVERS, createCoopHandler, createLimiter, createRooms } from '../../api/_coop/rooms.js';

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
    expect(k).toEqual({ slot: ticket.slot, id: ticket.id, name: NAME, offer: OFFER });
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
    const tickets = [];
    for (let i = 0; i < MAX_FRIENDS; i++) tickets.push((await knock()).ticket);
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

  it('is its host\'s to open again under the code they sent, when nobody renewed it, and nobody else\'s', async () => {
    const { send, code, secret, knock } = await opened({ draw: () => 'CDFHJK' });
    await vi.advanceTimersByTimeAsync(3 * 60 * MINUTE); // the host's phone was in a pocket
    expect((await knock()).status).toBe(404);
    expect((await send({ op: 'poll', code, secret })).status).toBe(404);
    expect((await send({ op: 'renew', code, secret: 'A'.repeat(32) })).status).toBe(404);
    expect((await send({ op: 'open' })).status, 'the code is not given to another').toBe(503);
    expect((await send({ op: 'renew', code, secret })).status).toBe(200);
    expect((await knock()).ticket).toBeTruthy();
    await vi.advanceTimersByTimeAsync(30 * MINUTE);
    expect((await send({ op: 'close', code, secret })).status).toBe(200);
    expect((await send({ op: 'renew', code, secret })).status, 'one closed stays closed').toBe(404);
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

describe('the relay\'s day', () => {
  /** Rooms with nothing between: what api/_coop/relay.js asks. */
  const at = (store) => createRooms({ store });
  let people = 0;
  /** Two more people, each at an address of their own. */
  const two = () => [`203.0.113.${people += 1}`, `198.51.100.${people}`];
  const ask = async (rooms, n = 1, who = two) => (await run(Promise.all(Array.from({ length: n }, () => rooms.takeShare(who()))))).filter((said) => said === 'taken').length;
  /** The places of the day's own list that anybody wrote on. */
  const placesOf = (store) => { const keys = new Set(), { set } = store; store.set = function noted(key, ...rest) { if (/^share:[\d-]+:\d+$/.test(key)) keys.add(key); return set.call(this, key, ...rest); }; return keys; };

  it('has so many shares and no more, on every server, to all who ask at once, and as many again the next day', async () => {
    const store = laggingStore();
    const one = at(store), two = at(store);
    expect(await ask(one, 15) + await ask(two, 15)).toBe(30);
    for (let i = 0; i < SHARES_A_DAY; i++) await ask(i % 2 ? one : two);
    expect(await ask(one, 3) + await ask(two, 3)).toBe(0);
    vi.setSystemTime(Date.now() + 86400_000);
    expect(await ask(one)).toBe(1);
  });

  it('is not all for one address, on whatever server and at whichever end: the rest is for everybody else', async () => {
    const store = laggingStore(), places = placesOf(store), servers = [at(store), at(store)], written = [], { set } = store;
    store.set = function noted(key, ...rest) { written.push(key); return set.call(this, key, ...rest); };
    let given = 0;
    for (let i = 0; i < SHARES_EACH + 4; i++) given += await ask(servers[i % 2], 1, () => (i % 3 ? ['192.0.2.1', two()[0]] : [two()[0], '192.0.2.1']));
    expect(given).toBe(SHARES_EACH);
    expect(places.size, 'being told no costs nobody a place').toBe(SHARES_EACH);
    expect(await ask(at(store), 1, () => ['192.0.2.1', '192.0.2.1'])).toBe(0);
    expect(servers.map((rooms) => rooms.over())).toEqual([false, false]);
    for (let i = 0; i < SHARES_A_DAY - SHARES_EACH; i++) given += await ask(servers[i % 2]);
    expect(given).toBe(SHARES_A_DAY);
    expect(await ask(servers[0])).toBe(0);
    expect(servers[0].over()).toBe(true);
    expect(written.join(), 'nobody\'s address').not.toMatch(/192\.0|203\.0|198\.51/);
  });

  it('loses nothing to a store that shows a write late', async () => {
    const store = laggingStore(1200), places = placesOf(store), rooms = at(store);
    expect(await ask(rooms, 6)).toBe(6);
    expect(places.size).toBe(6);
  });

  // The store answers a failed read as it answers for nothing there.
  it('is not given out again by a server that knows nothing yet and misses a read', async () => {
    const store = laggingStore(), get = store.get.bind(store);
    for (let given = 0; given < SHARES_A_DAY;) given += await ask(at(store), 10);
    for (let i = 0; i < 5; i++) {
      let misses = 1;
      expect(await ask(at({ ...store, get: async (key) => (misses-- > 0 ? null : get(key)), set: store.set.bind(store) }))).toBe(0);
    }
  });

  // The free plan's month (vercel.com/docs/plans/hobby): past it the site is paused. The rest of the game needs some too.
  it('is about half of what the free plan has in a month, every share of every day used', () => {
    const month = 31 * SHARES_A_DAY;
    expect(month * SHARE_BYTES).toBeLessThan(0.6 * 10e9);
    expect(month * ((SHARE_MS + 8000) / 3600_000) * 2).toBeLessThan(0.6 * 360);
  });

  it('gives nothing when the count cannot be kept', async () => {
    const store = laggingStore(), set = store.set.bind(store);
    store.set = async (key, ...rest) => { if (!key.startsWith('share:')) await set(key, ...rest); };
    const quiet = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const rooms = at(store), said = [];
    for (let i = 0; i < 45; i++) said.push(await run(rooms.takeShare(two())));
    const { get } = store;
    store.get = async () => { throw new Error('down'); };
    said.push(await run(rooms.takeShare(two())));
    expect([...new Set(said)], 'and nobody hears that the day is used up').toEqual(['unkept', 'down']);
    Object.assign(store, { get, set });
    expect(await ask(rooms, 3)).toBe(3);
    quiet.mockRestore();
  });

  it('is for a friend who was let in, and for nobody else', async () => {
    const store = laggingStore(), rooms = at(store);
    const { send } = service({ store });
    const comes = async (sdp) => {
      const { code, secret } = await send({ op: 'open' });
      const { ticket } = await send({ op: 'knock', code, name: NAME, offer: OFFER });
      await send({ op: 'answer', code, secret, slot: ticket.slot, id: ticket.id, sdp });
      return { code, secret, id: ticket.id };
    };
    const may = (knock) => run(rooms.mayMeet(knock));
    const friend = await comes(ANSWER), refused = await comes(null);
    expect([await may(friend), await may(refused), await may({ ...friend, id: 'x'.repeat(16) }), await may({ ...friend, code: 'CCCCCC' }), await may({}), await may({ code: ['CCCCCC'], id: {} })])
      .toEqual([true, false, false, false, false, false]);
    // They met, and meet again when that server's time is up, whatever became of the room.
    await rooms.met(friend);
    await send({ op: 'close', code: friend.code, secret: friend.secret });
    vi.setSystemTime(Date.now() + 600_000);
    expect(await may(friend)).toBe(true);
  });
});
