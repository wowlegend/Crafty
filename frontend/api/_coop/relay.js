// relay.js — carries two browsers' messages when their networks let no straight link through (src/net/relay.ts is their
// end, api/relay.js serves it on Vercel, scripts/dev/coopApi.mjs on this machine).
//
// Each of the two opens a WebSocket here and says which knock it is about; when both stand in this server, what one says the
// other hears, unread. A server lives five minutes, so before that both are told to turn: they open the next one and move over
// (`!turn`). Two that landed in different servers cannot see each other, and are told to try again.
//
// The day's shares (rooms.js) keep it to half of what the free plan has. So what is counted is what the socket itself carries,
// not only the messages in it, and what is not counted is not carried: a socket that is in no pair may say its first word and
// is cut off after that.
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
const TOP_UP = SHARE_BYTES / 4; // the next share is asked for with this much left
const FRAME = 40; // what a message costs besides its bytes: its frame, and the time a server takes over many small ones
const MAX_STATE = 2048;
const MAX_WORD = 65536;
const BEHIND = 32_000; // a state for somebody this far behind is dropped: the next says more
const STUCK = 8_000_000;

/**
 * @typedef {{ mayMeet(o): Promise<boolean>, met(o): Promise<void>, takeShare(): Promise<string> }} Rooms
 * @param {{ rooms: Rooms, lives?: number }} deps `lives`: how long a share lasts, ms
 */
export function createRelay({ rooms, lives = SHARE_MS }) {
  const waiting = new Map(); // `code:id` -> { ws, side, leave }
  const purses = new Map(); // `code:id` -> the share the two are using; they come back to it when a socket breaks
  let loose = 0;

  const close = (ws, why, because) => { if (ws.readyState > 1) return; ws.resume(); ws.close(why, because); }; // one held back would not hear the answer

  function newPurse(key) {
    const purse = { left: 0, until: Date.now() + lives, asking: null, failedAt: 0, last: false, no: '', pairs: new Set() };
    purses.set(key, purse);
    setTimeout(() => { if (purses.get(key) === purse) purses.delete(key); }, lives);
    return purse;
  }
  /** One more share for it. With none, a pair ends when it has nothing left: for today, or to try again if it was only not counted. */
  function fill(purse) {
    purse.asking ??= purse.inRequest(() => rooms.takeShare()).catch(() => 'down').then((said) => {
      purse.asking = null;
      if (said === 'taken') purse.left += SHARE_BYTES; else { purse.no = said; purse.last = said === 'full'; purse.failedAt = Date.now(); }
      for (const pair of [...purse.pairs]) if (purse.left > 0) pair.resume(); else pair.dry();
    });
    return purse.asking;
  }
  /** `size` has gone through. With nothing left, nobody is listened to until the next share is counted. */
  function spend(purse, size) {
    purse.left -= size;
    if (purse.left < TOP_UP && purse.pairs.size && !purse.asking && !purse.last && Date.now() - purse.failedAt > ASK_MS) fill(purse);
    if (purse.left <= 0) for (const pair of [...purse.pairs]) if (purse.asking) pair.pause(); else pair.dry();
  }

  function meet(a, b, key, knock, inRequest) {
    // Back within the share they have, after a break: the rest of it. Else, and at a turn, a new one.
    const old = purses.get(key);
    const purse = old && old.until - Date.now() > lives * 0.1 ? old : newPurse(key);
    const sides = [a, b], timers = [];
    let open = false, over = false;
    purse.inRequest = inRequest; // the newest: it lasts longest
    const note = () => inRequest(() => rooms.met(knock)).catch(() => {});
    const pair = {
      pause() { for (const ws of sides) ws.pause(); },
      resume() { for (const ws of sides) ws.resume(); },
      turn() { for (const ws of sides) if (ws.readyState === 1) ws.send('!turn'); },
      dry() { pair.end(purse.last ? ENDS.spent : ENDS.again, null, purse.no); },
      end(why, but, because) {
        if (over) return;
        over = true;
        purse.pairs.delete(pair);
        for (const t of timers) clearTimeout(t);
        clearInterval(here);
        for (const ws of sides) {
          let after = 0; // it may have been in the middle of a word, and that is counted too
          ws.count = (size) => { spend(purse, size); after += size; if (after > MAX_WORD) ws.terminate(); };
          if (ws !== but) close(ws, why, because);
        }
      },
    };
    sides.forEach((ws, i) => {
      const other = sides[1 - i];
      ws.count = (size) => spend(purse, size);
      ws.on('close', (code) => pair.end(code === ENDS.over ? ENDS.over : ENDS.again, ws));
      ws.answeredAt = Date.now();
      ws.on('pong', () => { ws.answeredAt = Date.now(); });
      ws.on('message', (data, binary) => {
        if (over) return;
        if (!open || (binary && data.length > MAX_STATE)) { pair.end(ENDS.no); return; }
        if (other.readyState !== 1 || (binary && other.bufferedAmount > BEHIND)) return;
        if (other.bufferedAmount > STUCK) { pair.end(ENDS.again); return; }
        other.send(data, { binary });
        spend(purse, data.length + FRAME);
      });
    });
    // Who hears nothing from the server dials again (src/net/relay.ts); who only hears nothing from a busy friend waits for them.
    const here = setInterval(() => {
      for (const ws of sides) {
        if (Date.now() - ws.answeredAt > DEAD_MS) { ws.terminate(); pair.end(ENDS.again, ws); return; }
        if (ws.readyState !== 1) continue;
        ws.ping();
        if (open) ws.send('!here');
        spend(purse, FRAME);
      }
    }, HERE_MS);
    const begin = async () => {
      if (purse.left <= 0 && !purse.last) await fill(purse);
      if (over) return;
      if (purse.left <= 0) { pair.dry(); return; }
      await note();
      if (over) return;
      open = true;
      const rest = purse.until - Date.now();
      // The note is written again: they need it in the next server, and nobody hears of a write that was lost.
      timers.push(setTimeout(() => { note(); pair.turn(); }, rest - lives * 0.07), setTimeout(() => pair.end(ENDS.again), rest + 8000));
      for (const ws of sides) if (ws.readyState === 1) ws.send('!ready');
    };
    purse.pairs.add(pair);
    begin();
  }

  /** A browser's socket (the `ws` package's), just opened, and the wire under it; `inRequest` runs a thing as part of it. */
  return function carry(ws, wire, inRequest = (fn) => fn()) {
    let said = 0;
    ws.count = (size) => { said += size; if (said > LOOSE_BYTES) ws.terminate(); };
    wire.on('data', (chunk) => ws.count(chunk.length));
    ws.on('error', () => {}); // its close follows
    if (loose >= LOOSE_MOST) { close(ws, ENDS.again); return; }
    loose += 1;
    let isLoose = true;
    const settled = () => { if (isLoose) loose -= 1; isLoose = false; };
    ws.once('close', settled);
    const late = setTimeout(() => close(ws, ENDS.again), HELLO_MS);
    ws.once('close', () => clearTimeout(late));
    ws.once('message', async (data, binary) => {
      clearTimeout(late);
      let hello = null;
      try { if (!binary && data.length < 200) hello = JSON.parse(String(data)); } catch { /* none */ }
      const { code, id, side } = hello ?? {};
      const knock = { code, id };
      ws.pause(); // whatever it sends meanwhile stays with it
      // One that could not be looked up may well have been let in: they come again.
      const mayMeet = (side === 'host' || side === 'friend') && await inRequest(() => rooms.mayMeet(knock)).catch(() => null);
      if (!mayMeet) { close(ws, mayMeet === null ? ENDS.again : ENDS.no); return; }
      if (ws.readyState !== 1) return;
      ws.resume();
      const key = `${code}:${id}`;
      // One of a pair that is already carried is back: its old socket is dead, or about to be, and the other may not know.
      for (const pair of purses.get(key)?.pairs ?? []) pair.turn();
      const there = waiting.get(key);
      if (there) there.leave();
      if (there && there.side !== side && there.ws.readyState === 1) {
        there.settled();
        settled();
        meet(there.ws, ws, key, knock, inRequest);
        return;
      }
      if (there) close(there.ws, ENDS.again); // this one's own, from before
      const early = () => { leave(); close(ws, ENDS.no); }; // nobody is there to hear it
      const leave = () => { clearTimeout(timer); ws.off('close', leave); ws.off('message', early); if (waiting.get(key)?.ws === ws) waiting.delete(key); };
      const timer = setTimeout(() => { leave(); close(ws, ENDS.again); }, WAIT_MS);
      ws.on('close', leave);
      ws.on('message', early);
      waiting.set(key, { ws, side, leave, settled });
    });
  };
}

/**
 * What a node server does with a browser that asks for a socket.
 * @param {{ rooms: Rooms, limit?: (who: string, cost: number) => boolean, lives?: number, requestOf?: () => (fn: () => Promise<any>) => Promise<any> }} deps
 *   `requestOf`: called as a request comes, how to run something later as part of it
 * @returns {(req, socket, head) => void}
 */
export function onUpgrade({ rooms, limit = createLimiter(), lives, requestOf = () => (fn) => fn() }) {
  const carry = createRelay({ rooms, lives });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_WORD, perMessageDeflate: false, closeTimeout: CLOSE_MS, maxFragments: 4 });
  return (req, socket, head) => {
    const asked = { method: 'POST', url: 'http://localhost/', headers: { get: (name) => req.headers[name] ?? null } };
    if (!sameOrigin(asked) || !limit(callerAt(req.headers['x-real-ip'] ?? ''), 4)) {
      socket.on('error', () => {}); // one that breaks off would take the server and everyone on it down
      socket.once('finish', () => socket.destroy());
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const inRequest = requestOf();
    sockets.handleUpgrade(req, socket, head, (ws) => carry(ws, socket, inRequest));
  };
}
