// rooms.js — introduces two browsers so they can connect to each other directly (api/coop.js serves it on Vercel,
// scripts/dev/coopApi.mjs on this machine). It holds an invite and the two WebRTC descriptions for minutes and never
// sees the game.
//
// The store has no atomic operation and no promise about when a write is seen, so:
//  - every key has one writer: `room:CODE` the host, `knock:CODE:n` the friend in that place, `answer:CODE:ID` the host;
//  - a friend who writes a place reads it back, and takes another when someone else got there last;
//  - a miss is read again before it counts, because a write, or a read that timed out, looks the same as nothing there.

/** Why a friend was turned away, where the host's browser says more than no. */
const WHYS = ['full'];

/** No vowels, so no words; no letter or digit that is easily read as another. */
export const CODE_ALPHABET = 'CDFHJKMNPQRTVWXY2346789';
export const CODE_LENGTH = 6;
export const CODE_SHAPE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
export const MAX_FRIENDS = 3;
export const STUN_SERVERS = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

const ROOM_TTL = 600;
const KNOCK_TTL = 120;
// THE RELAY'S LIMIT. Cloudflare gives 1,000 GB a month and bills what comes after, and counts nothing once a loan has run
// out. So each loan lasts LOAN_TTL, and a day has LOANS_A_DAY of them. A pair that sends all the game can send (30 KB a
// second each way) takes two thirds of a gigabyte in that time: every loan of a 31-day month at that rate is about 600 GB.
// A day is counted by itself, so a count the store loses costs one day and not the month. LOANS_EACH of them go to one
// address, so that nobody takes the day's from everyone else; whoever comes back within LOAN_AGAIN has the one they had.
export const LOAN_TTL = 3 * 3600;
export const LOANS_A_DAY = 30;
export const LOANS_EACH = 3;
const LOAN_AGAIN = LOAN_TTL / 2;
const LOAN_KEPT = 300;
const MAX_SDP = 8192;
const MAX_BODY = 12288;
const MISS_WAITS = [150, 350];
const WRITE_WAITS = [150, 200, 400, 800];

const ID_SHAPE = /^[\w-]{16}$/;
const SECRET_SHAPE = /^[\w-]{32}$/;
const SDP_SHAPE = /^v=0\r?\n[\x20-\x7e\r\n]*$/;

/** An answer other than the one asked for. `gone` covers a wrong secret too, so a guess learns nothing. */
class Refusal extends Error {
  constructor(error, status) {
    super(error);
    this.status = status;
  }
}
const gone = () => new Refusal('gone', 404);
const bad = () => new Refusal('bad', 400);
const down = () => new Refusal('down', 503);

const isInt = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const isSdp = (v) => typeof v === 'string' && v.length <= MAX_SDP && SDP_SHAPE.test(v);
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
const sha256 = async (text) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

function readName(name) {
  const { first, second, colour, ...rest } = name ?? {};
  if (Object.keys(rest).length || !isInt(first, 255) || !isInt(second, 255) || !isInt(colour, 0xffffff)) throw bad();
  return { first, second, colour };
}

/**
 * @param {object} deps
 * @param {{ get(key): Promise<any>, set(key, value, ttlSeconds): Promise<void>, delete(key): Promise<void> }} deps.store
 * @param {() => number} [deps.now] ms
 * @param {(bytes: number) => Uint8Array} [deps.random]
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 * @param {(ttlSeconds: number) => Promise<object[]>} [deps.mintTurn] absent when no relay is set up
 * @param {string} [deps.salt] kept secret, so that nobody can read an address out of what the loans are counted under
 */
export function createRooms({
  store,
  now = Date.now,
  random = (n) => crypto.getRandomValues(new Uint8Array(n)),
  sleep = (ms) => new Promise((done) => { setTimeout(done, ms); }),
  mintTurn = null,
  salt = '',
}) {
  const roomKey = (code) => `room:${code}`;
  const knockKey = (code, slot) => `knock:${code}:${slot}`;
  const answerKey = (code, id) => `answer:${code}:${id}`;
  const SLOTS = Array.from({ length: MAX_FRIENDS }, (_, slot) => slot);

  async function settle(read, waits) {
    let found = await read();
    for (const ms of waits) {
      if (found) break;
      await sleep(ms);
      found = await read();
    }
    return found;
  }

  const liveRoom = async (code) => {
    const room = await store.get(roomKey(code));
    return room && room.exp > now() ? room : null;
  };
  const liveKnock = async (code, slot) => {
    const held = await store.get(knockKey(code, slot));
    return held && held.at + KNOCK_TTL * 1000 > now() ? held : null;
  };

  async function needRoom(code) {
    if (!CODE_SHAPE.test(code)) throw gone();
    const room = await settle(() => liveRoom(code), MISS_WAITS);
    if (!room) throw gone();
    return room;
  }
  async function needHost(code, secret) {
    if (!SECRET_SHAPE.test(secret)) throw gone();
    const room = await needRoom(code);
    if (room.hash !== await sha256(secret)) throw gone();
    return room;
  }

  // Bytes past the last whole multiple of the alphabet are dropped so every symbol is as likely as the next, and a code
  // with three letters together is drawn again: with no vowels, three is where something rude begins.
  function drawCode() {
    const fair = 256 - (256 % CODE_ALPHABET.length);
    for (;;) {
      let code = '';
      while (code.length < CODE_LENGTH) {
        for (const byte of random(CODE_LENGTH)) {
          if (byte < fair && code.length < CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
        }
      }
      if (!/[A-Z]{3}/.test(code)) return code;
    }
  }

  const saveRoom = (code, hash) => store.set(roomKey(code), { hash, exp: now() + ROOM_TTL * 1000 }, ROOM_TTL);

  const lentHere = { day: '', by: new Map() }; // this instance's own marks, for a store that loses one
  /**
   * Put one more mark on the list at `key`; false when it holds `most`, or when the store will not keep it. Of two servers that
   * write at once one is overwritten, so each looks for its own mark, and puts it on the other's list when it is not there.
   */
  async function count(key, most) {
    const mark = base64url(random(6)), own = lentHere.by.get(key) ?? [];
    for (let tries = 0; tries < 4; tries++) {
      const all = new Set([...own, ...await store.get(key) ?? []]);
      if (all.size >= most) return false;
      await store.set(key, [...all, mark], 2 * 86400);
      let beaten = false;
      for (const ms of WRITE_WAITS) {
        await sleep(ms);
        const kept = await store.get(key) ?? [];
        if (kept.includes(mark)) { lentHere.by.set(key, [...own, mark]); return true; }
        if (kept.some((m) => !all.has(m))) { beaten = true; break; }
      }
      if (!beaten) return false;
    }
    return false;
  }
  let counting = Promise.resolve(false);
  /** Count one more loan of the relay today, for `who` and for everyone; false when either has had theirs. */
  function countLoan(who) {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (lentHere.day !== day) Object.assign(lentHere, { day, by: new Map() });
    // One after another: all who ask in the same moment would read the same count.
    counting = counting.catch(() => {}).then(async () => await count(`loans:${day}:${who}`, LOANS_EACH) && count(`loans:${day}`, LOANS_A_DAY));
    return counting;
  }

  // Someone else holds the place this knock was written to. A record from well before it is an old one still showing.
  const lostTo = (held, id, at) => held && held.id !== id && held.at > at - 3000;

  return {
    async open() {
      let code = drawCode();
      for (let tries = 0; await liveRoom(code); tries++) {
        if (tries === 4) throw down();
        code = drawCode();
      }
      const secret = base64url(random(24));
      await saveRoom(code, await sha256(secret));
      // The store swallows its own failures, and stops altogether once a month's allowance is spent: better said now
      // than after the code has been read out to a friend.
      if (!await settle(() => liveRoom(code), WRITE_WAITS)) throw down();
      return { code, secret };
    },

    async renew({ code, secret }) {
      const room = await needHost(code, secret);
      if (room.exp - now() < (ROOM_TTL - 60) * 1000) await saveRoom(code, room.hash);
      return {};
    },

    async poll({ code, secret }) {
      await needHost(code, secret);
      const held = await Promise.all(SLOTS.map((slot) => liveKnock(code, slot)));
      const knocks = [];
      held.forEach((k, slot) => {
        // A friend who lost a place in a tie may have left a second copy of the same knock behind.
        if (k && !knocks.some((other) => other.id === k.id)) knocks.push({ slot, id: k.id, who: k.who, name: k.name, offer: k.offer, again: k.again ?? null });
      });
      return { knocks };
    },

    async answer({ code, secret, slot, id, sdp, why }) {
      if (!isInt(slot, MAX_FRIENDS - 1) || !ID_SHAPE.test(id) || !(sdp === null || isSdp(sdp)) || !(why === undefined || WHYS.includes(why))) throw bad();
      await needHost(code, secret);
      const held = await settle(() => liveKnock(code, slot), MISS_WAITS);
      if (held?.id !== id) throw gone();
      await store.set(answerKey(code, id), { sdp, why }, KNOCK_TTL);
      await store.delete(knockKey(code, slot));
      return {};
    },

    async close({ code, secret }) {
      await needHost(code, secret);
      await Promise.all([roomKey(code), ...SLOTS.map((slot) => knockKey(code, slot))].map((key) => store.delete(key)));
      return {};
    },

    /**
     * `who` is the same each time one browser knocks, so that a host can turn it away for good. `again`: the id of this
     * friend's knock that was let in and could not connect. The host knows it by that.
     */
    async knock({ code, name, offer, who, again = null }) {
      const called = readName(name);
      if (!isSdp(offer) || !(who === undefined || ID_SHAPE.test(who)) || !(again === null || ID_SHAPE.test(again))) throw bad();
      await needRoom(code);
      const id = base64url(random(12));
      const tried = new Set();
      while (tried.size < MAX_FRIENDS) {
        const held = await Promise.all(SLOTS.map((slot) => liveKnock(code, slot)));
        const free = SLOTS.filter((slot) => !held[slot] && !tried.has(slot));
        if (!free.length) break;
        const slot = free.map((s) => [random(1)[0], s]).sort((a, b) => a[0] - b[0])[0][1];
        tried.add(slot);
        const at = now();
        await store.set(knockKey(code, slot), { id, at, who, name: called, offer, again }, KNOCK_TTL);
        // The first look waits, so that a friend who saw this place free at the same moment has written by then.
        let mine = false;
        for (const ms of WRITE_WAITS) {
          await sleep(ms);
          const seen = await liveKnock(code, slot);
          mine = seen?.id === id;
          if (mine || lostTo(seen, id, at)) break;
          if (ms === WRITE_WAITS.at(-1)) throw down();
        }
        if (mine) return { ticket: { code, slot, id, at } };
      }
      throw new Refusal('full', 409);
    },

    /** The friend went away: the place is free. The id is known to them and the host alone. */
    async leave({ code, slot, id }) {
      if (!CODE_SHAPE.test(code) || !isInt(slot, MAX_FRIENDS - 1) || !ID_SHAPE.test(id)) throw bad();
      if ((await liveKnock(code, slot))?.id === id) await store.delete(knockKey(code, slot));
      return {};
    },

    async wait({ code, slot, id, at }) {
      if (!isInt(slot, MAX_FRIENDS - 1) || !ID_SHAPE.test(id) || !isInt(at, Number.MAX_SAFE_INTEGER)) throw bad();
      if (!CODE_SHAPE.test(code)) return { state: 'gone' };
      const answer = () => store.get(answerKey(code, id));
      const told = ({ sdp, why }) => (sdp ? { state: 'answer', sdp } : { state: 'refused', why });
      const given = await answer();
      if (given) return told(given);
      if (at + KNOCK_TTL * 1000 <= now()) return { state: 'gone' };
      const [room, held] = await Promise.all([settle(() => liveRoom(code), MISS_WAITS), liveKnock(code, slot)]);
      if (room && !lostTo(held, id, at)) return { state: 'waiting' };
      // An answered knock's place goes to the next friend at once, which can show before the answer does.
      const late = await settle(answer, MISS_WAITS);
      return late ? told(late) : { state: 'gone' };
    },

    /**
     * The relay, for one friend whose straight link to their host failed: `id` is their knock, which the host has let in
     * and only the two of them know. The same loan for both. `relay` says why there is none: 'none' is set up, the day's
     * loans, or this caller's, are 'spent', or Cloudflare would not give it ('down').
     */
    async ice(/** @type {{ code?: string, id?: string }} */ { code, id } = {}, caller = '') {
      const without = (relay) => ({ iceServers: STUN_SERVERS, relay });
      if (id === undefined) return without('none');
      if (!CODE_SHAPE.test(code) || !ID_SHAPE.test(id)) throw bad();
      if (!mintTurn) return without('none');
      const key = `loan:${code}:${id}`;
      const kept = await store.get(key);
      if (kept) return { iceServers: [...STUN_SERVERS, ...kept], relay: 'lent' };
      await needRoom(code);
      if (!(await settle(() => store.get(answerKey(code, id)), MISS_WAITS))?.sdp) throw gone();
      const who = await sha256(`${salt} ${caller}`);
      let servers = await store.get(`lent:${who}`); // a phone that slept, a page loaded again
      if (!servers) {
        if (!await countLoan(who)) return without('spent');
        servers = await mintTurn(LOAN_TTL).catch(() => null);
        if (!servers) return without('down');
        await store.set(`lent:${who}`, servers, LOAN_AGAIN);
      }
      await store.set(key, servers, LOAN_KEPT);
      return { iceServers: [...STUN_SERVERS, ...servers], relay: 'lent' };
    },
  };
}

/** Cloudflare's relay credentials, or null when the two variables are not set. */
export function cloudflareTurn(env, fetchFn = fetch) {
  const { TURN_KEY_ID, TURN_KEY_API_TOKEN } = env;
  if (!TURN_KEY_ID || !TURN_KEY_API_TOKEN) return null;
  return async (ttl) => {
    const res = await fetchFn(`https://rtc.live.cloudflare.com/v1/turn/keys/${TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`turn: ${res.status}`);
    const { iceServers } = await res.json();
    const relays = [iceServers].flat().filter((s) => s?.username && s.credential).map(({ urls, username, credential }) => ({
      // Browsers refuse port 53, and gathering stalls on it.
      urls: [urls].flat().filter((url) => !/:53(\?|$)/.test(url)), username, credential,
    }));
    if (!relays.length) throw new Error('turn: no relay in the reply');
    return relays;
  };
}

/** Who an address is: itself, or the first half of an IPv6 one, since one phone or home has every address of the other half. */
export function callerAt(address) {
  if (!address.includes(':') || address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [front, back] = address.split('::').map((part) => (part ? part.split(':') : []));
  const groups = back ? [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back] : front;
  return groups.slice(0, 4).map((g) => parseInt(g, 16)).join(':');
}

/** A token bucket per caller, in this instance's memory only: addresses are neither logged nor stored. */
export function createLimiter({ now = Date.now, capacity = 60, perSecond = 2, maxCallers = 5000 } = {}) {
  const buckets = new Map();
  return (who, cost) => {
    const t = now();
    const was = buckets.get(who);
    const left = was ? Math.min(capacity, was.left + ((t - was.t) / 1000) * perSecond) : capacity;
    const ok = left >= cost;
    buckets.delete(who);
    buckets.set(who, { left: ok ? left - cost : left, t });
    // Oldest first, so what goes is whoever has been quiet longest.
    if (buckets.size > maxCallers) buckets.delete(buckets.keys().next().value);
    return ok;
  };
}

const COST = { open: 10, knock: 5, ice: 5, renew: 1, poll: 1, answer: 1, close: 1, leave: 1, wait: 1 };

const reply = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });

async function readBody(request) {
  const tooBig = () => new Refusal('big', 413);
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw tooBig();
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooBig();
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw bad();
  }
  if (!body || typeof body !== 'object' || !Object.hasOwn(COST, body.op)) throw bad();
  return body;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return request.method === 'GET';
  const host = request.headers.get('host') ?? new URL(request.url).host;
  return URL.canParse(origin) && new URL(origin).host === host;
}

/**
 * The HTTP face of the rooms: every operation is a POST of `{ op, ... }`, so no code or secret is ever in an address
 * that gets logged. A bare GET lists the public STUN servers, which is enough to see that the service is up.
 * @returns {(request: Request) => Promise<Response>}
 */
export function createCoopHandler({ rooms, limit = createLimiter(), callerOf = (request) => callerAt(request.headers.get('x-real-ip') ?? '') }) {
  return async (request) => {
    try {
      if (request.method !== 'GET' && request.method !== 'POST') return reply({ error: 'method' }, 405, { allow: 'GET, POST' });
      if (!sameOrigin(request)) return reply({ error: 'origin' }, 403);
      const caller = callerOf(request);
      if (request.method === 'GET') return limit(caller, 1) ? reply({ iceServers: STUN_SERVERS }) : reply({ error: 'slow' }, 429);
      const { op, ...args } = await readBody(request);
      if (!limit(caller, COST[op])) return reply({ error: 'slow' }, 429, { 'retry-after': '5' });
      return reply(await rooms[op](args, caller));
    } catch (err) {
      if (err instanceof Refusal) return reply({ error: err.message }, err.status);
      // The message alone: a request holds descriptions, and those hold addresses.
      console.error('coop:', err?.message);
      return reply({ error: 'down' }, 503);
    }
  };
}
