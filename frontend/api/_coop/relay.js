// relay.js — carries two browsers' messages when their networks let no straight link through (src/net/relay.ts is their
// end, api/relay.js serves it on Vercel, scripts/dev/coopApi.mjs on this machine).
//
// Each of the two opens a WebSocket here and says which knock it is about; when both stand in this server, what one says the
// other hears, unread. A server lives five minutes, so before that both are told to turn: they open the next one and move over
// (`!turn`). Two that landed in different servers cannot see each other, and are told to try again.
//
// The day's shares (rooms.js) keep it to half of what the free plan has, by one rule: at every moment somebody's purse pays for a
// socket, for every byte in and out and not only the messages, and only a share of the day fills a purse. While it carries a
// pair that is the pair's; before that, and once the pair has ended, it is that of the address it came from (FREE to begin with).
import { WebSocketServer } from 'ws';
import { ENDS } from './relayEnds.js';
import { callerAt, createLimiter, sameOrigin, SHARE_BYTES, SHARE_MS } from './rooms.js';

const HELLO_MS = 6000; // a page that builds its world comes to things late
const HERE_MS = 2000; // how often both hear from the server itself
const DEAD_MS = 7000; // a browser answers a ping even while its page is busy; one that has not in this long is gone
const WAIT_MS = 2000;
const CLOSE_MS = 1000; // for the other end to answer a close
const LOOSE_BYTES = 4096; // from a socket in no pair: its first word, and its answer to a close
const ASK_MS = 2000; // between two askings for a share, when the last could not be counted
const LOOSE_MOST = 60; // sockets in no pair, in one server
const CALLERS_MOST = 5000; // purses of addresses, in one server
const TOP_UP = SHARE_BYTES / 4; // the next share is asked for with this much left
const FRAME = 40; // what a message costs besides its bytes: its frame, and the time a server takes over many small ones
const DIAL = 3000; // what a socket costs before it says a word: the headers of the asking and of the answer, and its close
const A_MS = SHARE_BYTES / SHARE_MS; // what a socket in no pair costs a millisecond, in bytes: a server stays up for it
// What an address has before a share must pay for it: 35 s of standing about, a little more than one who waits for a friend
// that never comes needs. What it used of that goes on the pair's share as soon as it is in one.
const FREE = SHARE_BYTES / 8;
const MAX_STATE = 2048;
const MAX_WORD = 65536;
const BEHIND = 32_000; // a state for somebody this far behind is dropped: the next says more
const STUCK = 8_000_000;

/**
 * @typedef {{ mayMeet(o): Promise<boolean>, met(o): Promise<void>, takeShare(callers: string[]): Promise<string>, over(): boolean }} Rooms
 * @param {{ rooms: Rooms, lives?: number }} deps `lives`: how long a share lasts, ms
 */
export function createRelay({ rooms, lives = SHARE_MS }) {
  const waiting = new Map(); // `code:id` -> { ws, side, leave }
  const purses = new Map(); // `code:id` -> the purse of a pair; they come back to it when a socket breaks
  const callers = new Map(); // an address -> its own
  let loose = 0;

  const close = (ws, why, because) => { if (ws.readyState > 1) return; ws.resume(); ws.close(why, because); }; // one held back would not hear the answer

  /** @param {string[]} of the addresses its shares are for */
  const newPurse = (of, left) => ({ of, left, until: Date.now() + lives, ask: null, asking: null, failedAt: 0, no: '', pairs: new Set() });
  function purseOf(caller) {
    const purse = callers.get(caller) ?? newPurse([caller], FREE);
    callers.delete(caller);
    callers.set(caller, purse);
    if (callers.size > CALLERS_MOST) callers.delete(callers.keys().next().value); // whoever has been quiet longest
    return purse;
  }
  /** One more share for it. With none, a pair ends when it has nothing left: for today, or to try again if it was only not counted. */
  function fill(purse) {
    if (purse.asking || Date.now() - purse.failedAt < ASK_MS) return purse.asking;
    purse.asking = purse.ask(() => rooms.takeShare(purse.of)).catch(() => 'down').then((said) => {
      purse.asking = null;
      if (said === 'taken') { purse.left += SHARE_BYTES; purse.no = ''; } else { purse.no = said; purse.failedAt = Date.now(); }
      for (const pair of [...purse.pairs]) if (purse.left > 0) pair.resume(); else pair.dry();
    });
    return purse.asking;
  }
  /** `size` has gone through. With nothing left, nobody is listened to until the next share is counted. */
  function spend(purse, size) {
    purse.left -= size;
    if (purse.left < TOP_UP && purse.pairs.size) fill(purse);
    if (purse.left <= 0) for (const pair of [...purse.pairs]) if (purse.asking) pair.pause(); else pair.dry();
  }
  /** From now on `purse` pays for this socket. A pair's share has an end in time, so only an address pays for that by itself. */
  function charge(ws, purse) {
    const { payer, since } = ws;
    Object.assign(ws, { payer: purse, since: Date.now() });
    if (payer === ws.own) spend(payer, (ws.since - since) * A_MS);
  }
  const whyNone = (purse) => (purse.no === 'full' ? ENDS.spent : ENDS.again);

  async function meet(a, b, key, knock, ask) {
    // Back within the share they have, after a break: the rest of it. Else, and at a turn, a new one.
    const old = purses.get(key);
    const purse = old && old.until - Date.now() > lives * 0.1 ? old : newPurse([], 0);
    if (purse !== old) { purses.set(key, purse); setTimeout(() => { if (purses.get(key) === purse) purses.delete(key); }, lives); }
    const sides = [a, b], timers = [];
    let open = false, over = false;
    purse.of = sides.flatMap((ws) => ws.own.of);
    purse.ask = ask; // the newest: it lasts longest
    const tell = (word) => { for (const ws of sides) if (ws.readyState === 1) { ws.send(word); ws.count(FRAME); } };
    const note = () => ask(() => rooms.met(knock)).catch(() => {});
    const pair = {
      pause() { for (const ws of sides) ws.pause(); },
      resume() { for (const ws of sides) ws.resume(); },
      turn() { tell('!turn'); },
      dry() { pair.end(whyNone(purse), null, purse.no); },
      end(why, but, because) {
        if (over) return;
        over = true;
        purse.pairs.delete(pair);
        for (const t of timers) clearTimeout(t);
        clearInterval(here);
        for (const ws of sides) {
          if (open) ws.may = MAX_WORD; // it may be in the middle of a word
          charge(ws, ws.own);
          if (ws !== but) close(ws, why, because);
        }
      },
    };
    sides.forEach((ws, i) => {
      const other = sides[1 - i];
      ws.on('close', (code) => pair.end(code === ENDS.over ? ENDS.over : ENDS.again, ws));
      ws.answeredAt = Date.now();
      ws.on('pong', () => { ws.answeredAt = Date.now(); });
      ws.on('message', (data, binary) => {
        if (over) return;
        if (!open || (binary && data.length > MAX_STATE)) { pair.end(ENDS.no); return; }
        if (other.readyState !== 1 || (binary && other.bufferedAmount > BEHIND)) return;
        if (other.bufferedAmount > STUCK) { pair.end(ENDS.again); return; }
        other.send(data, { binary });
        other.count(data.length + FRAME);
      });
    });
    // Who hears nothing from the server dials again (src/net/relay.ts); who only hears nothing from a busy friend waits for them.
    const here = setInterval(() => {
      for (const ws of sides) {
        if (Date.now() - ws.answeredAt > DEAD_MS) { ws.terminate(); pair.end(ENDS.again, ws); return; }
        if (ws.readyState !== 1) continue;
        ws.ping();
        ws.count(FRAME);
      }
      if (open) tell('!here');
    }, HERE_MS);
    purse.pairs.add(pair);
    if (purse.left <= 0) await fill(purse);
    if (over) return;
    if (purse.left <= 0) { pair.dry(); return; }
    await note();
    if (over) return;
    open = true;
    for (const ws of sides) {
      charge(ws, purse);
      const used = Math.max(0, FREE - ws.own.left);
      ws.own.left += used;
      spend(purse, used);
    }
    const rest = purse.until - Date.now();
    // The note is written again: they need it in the next server, and nobody hears of a write that was lost.
    if (!over) timers.push(setTimeout(() => { note(); pair.turn(); }, rest - lives * 0.07), setTimeout(() => pair.end(ENDS.again), rest + 8000));
    tell('!ready');
  }

  /** A browser's socket (the `ws` package's), just opened, the wire under it, and who asks; `inRequest` runs a thing as part of it. */
  return async function carry(ws, wire, caller = '', inRequest = (fn) => fn()) {
    const own = purseOf(caller), ask = async (fn) => inRequest(fn);
    own.ask = ask;
    Object.assign(ws, { own, payer: own, since: Date.now(), may: LOOSE_BYTES });
    ws.count = (size) => { spend(ws.payer, size); if (ws.payer === own && (ws.may -= size) < 0) ws.terminate(); };
    ws.on('error', () => {}); // its close follows
    wire.on('data', (chunk) => ws.count(chunk.length));
    ws.once('close', () => charge(ws, own));
    // Told why, and gone before it can say a word: once the day is used up, or this address's part of it, that is all that goes on.
    const turnAway = (why, because) => { ws.close(why, because); wire.once('finish', () => wire.destroy()); wire.end(); };
    // Those of a pair that still has something left may come back to it, a phone from another address: its first word says which.
    if (rooms.over() && !(own.left > 0 && [...purses.values()].some((p) => p.left > 0))) { turnAway(ENDS.spent, 'full'); return; }
    if (loose >= LOOSE_MOST) { turnAway(ENDS.again, 'busy'); return; }
    loose += 1;
    let isLoose = true;
    const settled = () => { if (isLoose) loose -= 1; isLoose = false; };
    ws.once('close', settled);
    if (own.left <= 0) {
      ws.pause();
      await fill(own);
      if (own.left <= 0) { turnAway(whyNone(own), own.no); return; }
      ws.resume();
    }
    spend(own, DIAL);
    const hello = await firstWord(ws);
    if (!hello) { close(ws, ENDS.again); return; }
    const { code, id, side } = hello;
    const knock = { code, id }, key = `${code}:${id}`;
    if (rooms.over() && !(purses.get(key)?.left > 0)) { turnAway(ENDS.spent, 'full'); return; }
    // One that could not be looked up may well have been let in: they come again.
    const mayMeet = (side === 'host' || side === 'friend') && await ask(() => rooms.mayMeet(knock)).catch(() => null);
    if (mayMeet === null) { close(ws, ENDS.again, 'down'); return; }
    if (!mayMeet) { close(ws, ENDS.no); return; }
    if (ws.readyState !== 1) return;
    ws.resume();
    // One of a pair that is already carried is back: its old socket is dead, or about to be, and the other may not know.
    for (const pair of purses.get(key)?.pairs ?? []) pair.turn();
    const there = waiting.get(key);
    if (there) there.leave();
    if (there && there.side !== side && there.ws.readyState === 1) {
      there.settled();
      settled();
      await meet(there.ws, ws, key, knock, ask);
      return;
    }
    if (there) close(there.ws, ENDS.again); // this one's own, from before
    const early = () => { leave(); close(ws, ENDS.no); }; // nobody is there to hear it
    const leave = () => { clearTimeout(timer); ws.off('close', leave); ws.off('message', early); if (waiting.get(key)?.ws === ws) waiting.delete(key); };
    const timer = setTimeout(() => { leave(); close(ws, ENDS.again); }, WAIT_MS);
    ws.on('close', leave);
    ws.on('message', early);
    waiting.set(key, { ws, side, leave, settled });
  };
}

/** The first thing a socket says, read, with whatever it sends after that left waiting; null when it says nothing for long. */
const firstWord = (ws) => new Promise((done) => {
  const late = setTimeout(done, HELLO_MS, null);
  ws.once('close', () => { clearTimeout(late); done(null); });
  ws.once('message', (data, binary) => {
    clearTimeout(late);
    ws.pause();
    let hello = null;
    try { if (!binary && data.length < 200) hello = JSON.parse(String(data)); } catch { /* none */ }
    done(hello ?? {});
  });
});

/**
 * What a node server does with a browser that asks for a socket.
 * @param {{ rooms: Rooms, limit?: (who: string, cost: number) => boolean, lives?: number, requestOf?: () => (fn: () => Promise<any>) => Promise<any> }} deps
 *   `requestOf`: called as a request comes, how to run something later as part of it
 * @returns {(req, socket, head) => void}
 */
export function onUpgrade({ rooms, limit = createLimiter(), lives, requestOf = () => (fn) => fn() }) {
  const carry = createRelay({ rooms, lives });
  // No browser sends a ping, and an answer to one would go out uncounted.
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_WORD, perMessageDeflate: false, closeTimeout: CLOSE_MS, maxFragments: 4, autoPong: false });
  return (req, socket, head) => {
    const asked = { method: 'POST', url: 'http://localhost/', headers: { get: (name) => req.headers[name] ?? null } };
    const caller = callerAt(req.headers['x-real-ip'] ?? '');
    if (!sameOrigin(asked) || !limit(caller, 4)) {
      socket.on('error', () => {}); // one that breaks off would take the server and everyone on it down
      socket.once('finish', () => socket.destroy());
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const inRequest = requestOf();
    sockets.handleUpgrade(req, socket, head, (ws) => {
      carry(ws, socket, caller, inRequest).catch((err) => { console.error('relay:', err?.message); ws.terminate(); });
    });
  };
}
