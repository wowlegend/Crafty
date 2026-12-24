// The page's end of the relay (src/net/relay.ts) and Cloudflare's (cloud/pair.ts), both as they are, over sockets that are only a
// model of theirs, on a stepped clock: a line can die here with nobody told. Vercel's end, over real ones, is in relay.test.js.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ENDS } from '../../api/_coop/relayEnds.js';
import { relayLink } from '../../src/net/relay.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }));
const { Pair } = await import('../../cloud/pair.ts');

const LAG = 20, CODE = 'CDF234', ID = 'x'.repeat(16), HELLO = (side) => JSON.stringify({ code: CODE, id: ID, side });
let pair, door, day, wires, dials, ends, cut;
/** Whose new sockets reach nothing, and whose page stands still, with what waits for it. */
let cutOff, still;
/** Whose page is running, null for the server: its timers and sockets are its own. */
let on = null;
const as = (side, fn) => (...args) => {
  if (still[side]) { still[side].push(() => as(side, fn)(...args)); return; }
  const was = on;
  on = side;
  try { fn(...args); } finally { on = was; }
};

/** One socket, both its ends. `dead`: nothing passes any more, and neither end is told. */
class Page {
  static OPEN = 1;
  readyState = 0; bufferedAmount = 0; dead = false;
  constructor(url) { this.url = String(url); this.side = on; dials[on] += 1; wires.push(this); this.dial(); }
  dial() {
    if (this.readyState) return;
    if (cutOff === this.side) { setTimeout(() => this.dial(), 1000); return; }
    this.up(async () => {
      this.server = (await pair.fetch({ url: this.url, headers: { get: () => 'websocket' } })).webSocket;
      this.server.page = this;
      this.down(() => { if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); } });
    });
  }
  up(fn) { setTimeout(() => { if (!this.dead) fn(); }, LAG); }
  down(fn) { const { side } = this; as(null, () => setTimeout(() => { if (!this.dead) as(side, fn)(); }, LAG))(); }
  send(data) { this.up(() => { if (this.server.readyState === 1) this.server.tell('message', { data }); }); }
  close(code = 1005) { if (this.readyState >= 2) return; this.shut(code); this.up(() => this.server?.shut(code)); }
  shut(code, reason = '') { if (this.readyState >= 3) return; this.readyState = 3; this.onclose?.({ code, reason }); }
}
class Server extends EventTarget {
  readyState = 1;
  accept() {}
  tell(type, more) { this.dispatchEvent(Object.assign(new Event(type), more)); }
  send(data) { if (this.readyState !== 1) throw new TypeError('closed'); this.page.down(() => this.page.onmessage?.({ data })); }
  close(code, reason) { if (this.readyState >= 2) return; this.readyState = 2; this.page.down(() => { this.page.shut(code, reason); this.page.up(() => this.shut(code)); }); }
  shut(code) { if (this.readyState >= 3) return; this.readyState = 3; this.tell('close', { code }); }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  for (const k of ['setTimeout', 'setInterval']) { const real = globalThis[k]; vi.stubGlobal(k, (fn, ms) => real(as(on, fn), ms)); }
  vi.stubGlobal('location', { origin: 'https://game.test' });
  vi.stubGlobal('WebSocket', Page);
  vi.stubGlobal('crypto', { subtle: { digest: async () => new ArrayBuffer(32) } });
  vi.stubGlobal('WebSocketPair', class { constructor() { this[0] = this[1] = new Server(); } });
  vi.stubGlobal('Response', class { constructor(_, more) { Object.assign(this, more); } });
  door = { mayMeet: vi.fn(async () => true), met: vi.fn(async () => {}) };
  day = { take: vi.fn(async () => true) };
  const of = (it) => ({ idFromName: (name) => name, get: () => it });
  cut = vi.fn();
  const kv = new Map(), storage = { kv: { get: (k) => kv.get(k), put: (k, v) => kv.set(k, v) }, setAlarm: async () => {}, deleteAll: async () => kv.clear() };
  pair = new Pair({ waitUntil() {}, abort: cut, storage }, { DOORS: of(door), DAYS: of(day), HALLS: of({ share: async () => ({ ok: true, over: [] }) }) });
  wires = []; dials = { host: 0, friend: 0 }; ends = {}; still = {}; cutOff = on = null;
});
afterEach(() => { still = {}; for (const { link } of Object.values(ends)) link.close(); vi.unstubAllGlobals(); vi.useRealTimers(); });

/** `s` seconds, and `each` ten times in every one. */
const pass = async (s, each = () => {}) => { for (let i = 0; i < s * 10; i++) { each(); await vi.advanceTimersByTimeAsync(100); } };
async function ask(side) {
  on = side;
  const link = relayLink(CODE, ID, side), end = ends[side] = { link, words: [], over: 0 };
  for (let i = 0; i < 9; i++) await null; // it works out where the server keeps the two first
  on = null;
  link.onMessage = (m) => end.words.push(m.n);
  link.onClose = () => { end.over = Date.now(); };
}
async function both() { await ask('host'); await ask('friend'); await pass(1); }
const socketOf = (side) => wires.filter((w) => w.side === side && w.readyState === 1).at(-1);
let n;
/** Both say the next number, `times` over. */
const talk = (times = 1) => () => { for (let i = 0; i < times; i++) { n += 1; for (const { link } of Object.values(ends)) link.send({ t: 'n', n }); } };
const gone = () => [!!ends.host.over, !!ends.friend.over];
const heard = () => [ends.host.words, ends.friend.words].map((words) => words.filter((w, i) => w === i + 1).length);
beforeEach(() => { n = 0; });

it.each(['host', 'friend'])('when the %s\'s phone changes networks, and nobody is told, all that both say is heard', async (who) => {
  await both();
  await pass(2, talk());
  socketOf(who).dead = true;
  await pass(20, talk());
  await pass(2);
  expect(dials[who]).toBeGreaterThan(1);
  expect([gone(), heard()]).toEqual([[false, false], [n, n]]);
});

it('a break of ten seconds in a busy fight is over a moment after the line is back', async () => {
  await both();
  const fight = talk(9);
  await pass(3, fight);
  const ws = socketOf('friend');
  cutOff = 'friend';
  ws.server.shut(1006);
  ws.dead = true;
  await pass(10, fight);
  cutOff = null;
  const before = dials.friend;
  await pass(3, fight);
  await pass(1);
  expect([gone(), heard()]).toEqual([[false, false], [n, n]]);
  expect(dials.friend - before).toBeLessThan(3);
});

it('a page that says far more than any fight is shut out, and by a new socket it is not let say as much again', async () => {
  await ask('host');
  await pass(1);
  let words = 0;
  /** A socket of no game's, that says ten thousand words as soon as it is let in. */
  const flood = async () => {
    on = 'friend';
    const ws = new Page(`wss://game.test/?to=${'A'.repeat(43)}`);
    on = null;
    let why = 0;
    ws.onopen = () => ws.send(HELLO('friend'));
    ws.onmessage = ({ data }) => { if (data === '!ready') for (let i = 0; i < 10_000; i++) ws.send('x'); };
    ws.onclose = ({ code }) => { why = code; };
    await pass(2);
    return why;
  };
  const listen = () => { const ws = socketOf('host'), was = ws.onmessage; ws.onmessage = (e) => { if (e.data === 'x') words += 1; was(e); }; };
  listen();
  expect(await flood()).toBe(ENDS.no);
  const first = words;
  expect(first).toBeLessThan(5000);
  await pass(1);
  listen();
  expect(await flood()).toBe(ENDS.no);
  expect(words - first).toBeGreaterThan(0);
  expect(words - first).toBeLessThan(first);
});

it('a line that died with nobody told is noticed as soon as on Vercel: the friend is shown it, and knows in fifteen seconds or so that it is over', async () => {
  await both();
  const cut = Date.now();
  let shown = 0;
  cutOff = 'host';
  socketOf('host').dead = true;
  await pass(40, () => { if (ends.friend.link.mending) shown ||= Date.now(); });
  expect(shown - cut).toBeGreaterThan(5000);
  expect(shown - cut).toBeLessThan(11_000);
  expect(ends.friend.over - cut).toBeGreaterThan(12_000);
  expect(ends.friend.over - cut).toBeLessThan(17_000);
});

it('a friend whose computer stands still for twelve seconds while it builds the world loses nothing', async () => {
  await both();
  still.friend = [];
  await pass(12, talk());
  const late = still.friend;
  still = {};
  for (const fn of late) fn();
  await pass(2, talk());
  await pass(1);
  expect([gone(), heard()]).toEqual([[false, false], [n, n]]);
});

it('one who comes to the relay where nobody is knows that nobody was there, by a timer that is a little late too', async () => {
  const real = globalThis.setInterval;
  vi.stubGlobal('setInterval', (fn, ms) => real(fn, ms === 1000 ? 1002 : ms));
  await ask('host');
  await pass(36);
  expect([!!ends.host.over, ends.host.link.alone]).toEqual([true, true]);
});

it('and one whose knock could not be looked up all that time is not told so', async () => {
  door.mayMeet.mockRejectedValue(new Error('down'));
  await ask('host');
  await pass(36);
  expect([!!ends.host.over, ends.host.link.alone]).toEqual([true, undefined]);
});

it('one bad moment of the door or of the day\'s count, and they try again', async () => {
  door.mayMeet.mockRejectedValueOnce(new Error('a bad moment'));
  day.take.mockRejectedValueOnce(new Error('a bad moment'));
  await both();
  await pass(3);
  await pass(1, talk());
  await pass(1);
  expect([day.take.mock.calls.length, gone(), heard()]).toEqual([2, [false, false], [n, n]]);
});

it('a pair whose line breaks every four minutes takes no less of the day than one whose line holds', async () => {
  await both();
  for (let i = 0; i < 8; i++) { await vi.advanceTimersByTimeAsync(240_000); socketOf('friend').server.shut(1006); }
  await pass(2);
  expect(gone()).toEqual([false, false]);
  expect(day.take.mock.calls.length).toBeGreaterThan(5);
});

// Chrome runs a page's repeating timers once a minute when it has been out of sight for five and makes no sound. What a socket brings
// is heard all the while, and such a host's world goes on (src/net/heartbeat.ts).
it('a host whose page is out of sight keeps a friend whose line was broken for five seconds', async () => {
  const real = globalThis.setInterval, second = () => Math.floor(Date.now() / 1000) % 60;
  vi.stubGlobal('setInterval', (fn, ms) => real(on === 'host' ? () => { if (second() === 0) fn(); } : fn, ms));
  await both();
  await pass(120, talk());
  while (second() !== 57) await pass(0.1, talk());
  const ws = socketOf('friend');
  cutOff = 'friend';
  ws.server.shut(1006);
  ws.dead = true;
  as('friend', () => ws.shut(1006))();
  await pass(5, talk());
  cutOff = null;
  await pass(8, talk());
  await pass(1);
  expect([gone(), heard()]).toEqual([[false, false], [n, n]]);
});

// A server's goodbye does not end a line: the other end has to hang up, and until then the place is awake and its words are carried, for money.
it('a line that is held after its goodbye is cut, and nobody is cut who hangs up or meets', async () => {
  await both();
  await pass(2, talk());
  ends.friend.link.close();
  await pass(12);
  expect(cut, 'all hung up').not.toHaveBeenCalled();
  on = 'host'; const rude = new Page(`wss://game.test/?to=${'A'.repeat(43)}`); on = null;
  await pass(1);
  rude.server.shut = () => {}; // it answers no goodbye
  await pass(7);
  expect(cut, 'its hello is waited for').not.toHaveBeenCalled();
  await pass(3);
  expect(cut).toHaveBeenCalled();
});

it('a friend whose line breaks all evening is not cut off for what the old lines still held, and one line that talks on is', async () => {
  await both();
  const olds = [];
  for (let i = 0; i < 8; i++) {
    await pass(2, talk());
    const ws = socketOf('friend'), { server } = ws;
    olds.push(server);
    ws.dead = true; server.shut = () => {};
    await pass(14, talk());
    for (let k = 0; k < 140; k++) server.tell('message', { data: 'x' }); // nine seconds of play
  }
  expect([dials.friend > 8, gone()]).toEqual([true, [false, false]]);
  expect(cut, 'the friends play').not.toHaveBeenCalled();
  for (let k = 0; k < 400; k++) olds[0].tell('message', { data: 'x' });
  expect(cut).toHaveBeenCalled();
});
