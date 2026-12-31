// rooms.js — introduces two browsers so they can connect to each other directly (api/coop.js serves it on Vercel,
// scripts/dev/coopApi.mjs on this machine). It holds the two WebRTC descriptions for two minutes and an invite for half a day,
// and never sees the game.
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
export const MAX_FRIENDS = 4;
export const STUN_SERVERS = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

const ROOM_TTL = 600;
// A room nobody renews is shut to everyone after ROOM_TTL, and only its host may open it again, for this long: a phone that
// looks at another app stands still, and the link that was sent has to be good when they are back.
const HELD_TTL = 12 * 3600;
const KNOCK_TTL = 120;
// THE RELAY'S DAY (./relay.js), in shares: each is one pair, for SHARE_MS or SHARE_BYTES, whichever is gone first. The free
// plan has no bill. It has 10 GB a month between browsers and functions, both ways counted, and 360 GB-hours of memory, and a
// site that goes past them is paused. A day's shares all used are 160 MB and 3.2 hours of a 2 GB server: every day of a
// 31-day month like that is 5 GB and 200 GB-hours, about half of each. A share that cannot be counted is not given.
export const SHARES_A_DAY = 40;
export const SHARE_MS = 285_000;
export const SHARE_BYTES = 4_000_000;
// Of those, one address may have this many: two hours of a pair, a family's evening, since they take one every 4.4 minutes.
// The other twelve are 53 minutes that whoever sits at one address cannot take from everybody else.
export const SHARES_EACH = 28;
const PAIR_TTL = 900;
const MAX_SDP = 8192;
const MAX_BODY = 12288;
const MISS_WAITS = [150, 350];
const WRITE_WAITS = [150, 200, 400, 800];

const ID_SHAPE = /^[\w-]{16}$/;
const SECRET_SHAPE = /^[\w-]{32}$/;
const SDP_SHAPE = /^v=0\r?\n[\x20-\x7e\r\n]*$/;

/** An answer other than the one asked for. `gone` covers a wrong secret too, so a guess learns nothing. */
export class Refusal extends Error {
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

// Bytes past the last whole multiple of the alphabet are dropped so every symbol is as likely as the next, and a code
// with three letters together is drawn again: with no vowels, three is where something rude begins.
export function drawCode(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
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

/**
 * @param {object} deps
 * @param {{ get(key): Promise<any>, set(key, value, ttlSeconds): Promise<void>, delete(key): Promise<void> }} deps.store
 * @param {() => number} [deps.now] ms
 * @param {(bytes: number) => Uint8Array} [deps.random]
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 * @param {() => string} [deps.draw] a code nobody has yet, as far as it knows
 */
export function createRooms({
  store,
  now = Date.now,
  random = (n) => crypto.getRandomValues(new Uint8Array(n)),
  sleep = (ms) => new Promise((done) => { setTimeout(done, ms); }),
  draw = () => drawCode(random),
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

  const heldRoom = (code) => store.get(roomKey(code));
  async function needRoom(code, read = liveRoom) {
    if (!CODE_SHAPE.test(code)) throw gone();
    const room = await settle(() => read(code), MISS_WAITS);
    if (!room) throw gone();
    return room;
  }
  async function needHost(code, secret, read = liveRoom) {
    if (!SECRET_SHAPE.test(secret)) throw gone();
    const room = await needRoom(code, read);
    if (room.hash !== await sha256(secret)) throw gone();
    return room;
  }

  const saveRoom = (code, hash) => store.set(roomKey(code), { hash, exp: now() + ROOM_TTL * 1000 }, HELD_TTL);

  // THE COUNT OF THE DAY. There is a list of places for everybody, and one for each address; a share takes a place in the first and
  // in that of each end's address. A place is a key of its own, taken as a friend takes one at the door: a read that fails or a
  // write that shows late can cost one place, never the count.
  const ALL = null;
  const known = { day: '', lists: new Map() }; // this server's own memory of them
  const today = () => new Date(now()).toISOString().slice(0, 10);
  function listOf(who) {
    const day = today();
    if (known.day !== day) Object.assign(known, { day, lists: new Map() });
    // `gone`: places the store showed as taken. `mine`: one that this server chose, and may have written, and has not used.
    if (!known.lists.has(who)) known.lists.set(who, { day, who, most: who === ALL ? SHARES_A_DAY : SHARES_EACH, gone: new Set(), mine: null });
    return known.lists.get(who);
  }
  const isFull = (who) => { const list = known.day === today() && known.lists.get(who); return !!list && list.gone.size >= list.most; };

  /** Choose a place that nobody has, or keep the one chosen before; false when the store has shown every one taken. */
  async function find(list) {
    if (list.mine) return true;
    const whose = list.who === ALL ? '' : `${await sha256(`${list.day} ${list.who}`)}:`; // no address stands in the store
    const free = Array.from({ length: list.most }, (_, n) => n).filter((n) => !list.gone.has(n)).map((n) => [random(1)[0], n]).sort((a, b) => a[0] - b[0]);
    for (const [, n] of free) {
      const key = `share:${list.day}:${whose}${n}`;
      if (!await settle(() => store.get(key), MISS_WAITS)) { list.mine = { n, key, mark: base64url(random(6)) }; return true; }
      list.gone.add(n);
    }
    return false;
  }
  /**
   * Put this server's mark on the place it chose, and see it there twice: 'taken'. '' when somebody else got there last. When
   * the store shows nothing it is 'unkept', and the same place is looked at next time: the write may only be late.
   */
  async function claim(list) {
    const { n, key, mark } = list.mine;
    let kept = await store.get(key);
    if (!kept) await store.set(key, mark, 2 * 86400);
    for (const ms of WRITE_WAITS) {
      const was = kept;
      await sleep(ms);
      kept = await store.get(key) ?? kept;
      if (kept && kept === was) break;
    }
    if (!kept) return 'unkept';
    if (kept === mark) return 'taken';
    list.gone.add(n);
    list.mine = null;
    return '';
  }
  async function countShare(callers) {
    const lists = [ALL, ...new Set(callers)].map(listOf);
    // Nothing is written before every list has a place, so an address that has had its part costs nobody else one.
    while ((await Promise.all(lists.map(find))).every(Boolean)) {
      const said = await Promise.all(lists.map(claim));
      if (said.includes('unkept')) return 'unkept';
      if (said.includes('')) continue;
      for (const list of lists) { list.gone.add(list.mine.n); list.mine = null; }
      return 'taken';
    }
    return 'full';
  }
  let counting = Promise.resolve('');

  // Someone else holds the place this knock was written to. A record from well before it is an old one still showing.
  const lostTo = (held, id, at) => held && held.id !== id && held.at > at - 3000;

  return {
    async open() {
      let code = draw();
      for (let tries = 0; await heldRoom(code); tries++) {
        if (tries === 4) throw down();
        code = draw();
      }
      const secret = base64url(random(24));
      await saveRoom(code, await sha256(secret));
      // The store swallows its own failures, and stops altogether once a month's allowance is spent: better said now
      // than after the code has been read out to a friend.
      if (!await settle(() => liveRoom(code), WRITE_WAITS)) throw down();
      return { code, secret };
    },

    /** The room stays open, or is open again. */
    async renew({ code, secret }) {
      const room = await needHost(code, secret, heldRoom);
      if (room.exp - now() < (ROOM_TTL - 60) * 1000) await saveRoom(code, room.hash);
      return {};
    },

    async poll({ code, secret }) {
      await needHost(code, secret);
      const held = await Promise.all(SLOTS.map((slot) => liveKnock(code, slot)));
      const knocks = [];
      held.forEach((k, slot) => {
        // A friend who lost a place in a tie may have left a second copy of the same knock behind.
        if (k && !knocks.some((other) => other.id === k.id)) knocks.push({ slot, id: k.id, who: k.who, name: k.name, offer: k.offer });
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

    /** One that ran out too: its host could open it again, and by a poll still on its way it might be. */
    async close({ code, secret }) {
      await needHost(code, secret, heldRoom);
      await Promise.all([roomKey(code), ...SLOTS.map((slot) => knockKey(code, slot))].map((key) => store.delete(key)));
      return {};
    },

    /** `who` is the same each time one browser knocks, so that a host can turn it away for good. */
    async knock({ code, name, offer, who }) {
      const called = readName(name);
      if (!isSdp(offer) || !(who === undefined || ID_SHAPE.test(who))) throw bad();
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
        await store.set(knockKey(code, slot), { id, at, who, name: called, offer }, KNOCK_TTL);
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

    /** Whether the relay carries knock `id`: the host has let it in, and only the two of them know it. */
    async mayMeet({ code, id }) {
      if (!CODE_SHAPE.test(code) || !ID_SHAPE.test(id)) return false;
      return !!await settle(async () => await store.get(`pair:${code}:${id}`) || (await store.get(answerKey(code, id)))?.sdp, MISS_WAITS);
    },
    /** They met, so they may meet again when this server's time is up; the room may be closed or have a new code by then. */
    async met({ code, id }) { await store.set(`pair:${code}:${id}`, 1, PAIR_TTL); },
    /** Whether the store has shown this server that the day is used up. */
    over: () => isFull(ALL),
    /**
     * One more share of the relay's day, for the addresses of the two ends: 'taken', or why there is none: the day, or an
     * address's part of it, is 'full', or the store would not keep it ('unkept') or say anything ('down').
     */
    async takeShare(callers = []) {
      if (isFull(ALL) || callers.some(isFull)) return 'full';
      // One after another: all who ask in the same moment would read the same count.
      counting = counting.catch(() => {}).then(() => countShare(callers));
      return counting.catch((err) => { console.error('coop: no share', err?.message); return 'down'; });
    },
  };
}

/** Who an address is: itself, or the first half of an IPv6 one, since one phone or home has every address of the other half. */
export function callerAt(address) {
  if (!address.includes(':') || address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [front, back] = address.split('::').map((part) => (part ? part.split(':') : []));
  const groups = back ? [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back] : front;
  return groups.slice(0, 4).map((g) => parseInt(g, 16)).join(':');
}

/** A token bucket per caller, wide enough for four who wait at one address and their host, in this instance's memory only: addresses are neither logged nor stored. */
export function createLimiter({ now = Date.now, capacity = 60, perSecond = 3, maxCallers = 5000 } = {}) {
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

const COST = { open: 10, knock: 5, renew: 1, poll: 1, answer: 1, close: 1, leave: 1, wait: 1 };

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

/** Only the game's own pages may ask. */
export function sameOrigin(request) {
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
      return reply(await rooms[op](args));
    } catch (err) {
      if (err instanceof Refusal) return reply({ error: err.message }, err.status);
      // The message alone: a request holds descriptions, and those hold addresses.
      console.error('coop:', err?.message);
      return reply({ error: 'down' }, 503);
    }
  };
}
