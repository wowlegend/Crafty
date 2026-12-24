// What a break of the line does to two who play by the relay, on a stepped clock. The server here only joins the two, tells them it is
// there and notices one that is gone, as api/_coop/relay.js does; that one, over real sockets, is in tests/net/relay.test.js.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ENDS } from '../../api/_coop/relayEnds.js';
import { SILENT_MS } from './link.ts';
import { relayLink } from './relay.ts';

const LAG = 20, WAIT_MS = 2000, HERE_MS = 2000, DEAD_MS = 7000;
/** Each side's line: 'up'; 'dead': nothing passes and nobody is told; 'asleep': the page stands still in another app. */
let line, ends, pair, waiting;
/** Whose page is running, null for the server: what it sets going goes on as its own. */
let on = null;
const as = (side, fn) => (...args) => {
  if (line[side] === 'asleep') { ends[side].later.push(() => as(side, fn)(...args)); return; }
  const was = on;
  on = side;
  try { fn(...args); } finally { on = was; }
};
const server = (fn) => as(null, fn)();
/** `side`'s page asks for the relay. It works out where the server keeps the two first, and is still that page's work. */
async function ask(side, id) {
  on = side;
  const link = relayLink('CDF234', id, side);
  for (let i = 0; i < 9; i++) await null;
  on = null;
  return link;
}

class Socket {
  static OPEN = 1;
  readyState = 0;
  bufferedAmount = 0;
  constructor() { this.side = on; this.dial(); }
  dial() { if (line[this.side] === 'up') this.hear(() => { this.readyState = 1; this.onopen?.(); }); else setTimeout(() => { if (this.readyState === 0) this.dial(); }, 1000); }
  /** What comes to this page. */
  hear(fn) { const { side } = this; server(() => setTimeout(() => { if (line[side] !== 'dead') as(side, () => { if (this.readyState < 3) fn(); })(); }, LAG)); }
  send(data) { if (line[this.side] === 'up') server(() => { if (this.met) pair?.pass(this, data); else { this.met = true; meet(this); } }); }
  shut(code) { this.readyState = 3; this.onclose?.({ code, reason: '' }); }
  close(code) { if (this.readyState === 3) return; this.shut(code); if (line[this.side] === 'up') server(() => pair?.end(this, code)); }
}
function meet(ws) {
  pair?.end(null, ENDS.again);
  const other = waiting;
  waiting = null;
  if (!other || other.side === ws.side) { waiting = ws; setTimeout(() => { if (waiting === ws) { waiting = null; ws.hear(() => ws.shut(ENDS.again)); } }, WAIT_MS); return; }
  const two = [ws, other], heard = { host: Date.now(), friend: Date.now() };
  const mine = pair = {
    pass(from, data) { if (two.includes(from)) { const to = two.find((s) => s !== from); to.hear(() => to.onmessage?.({ data })); } },
    end(by, code) { if (pair !== mine || (by && !two.includes(by))) return; pair = null; for (const s of two) if (s !== by) s.hear(() => s.shut(code === ENDS.over ? code : ENDS.again)); },
    tick() {
      for (const s of two) {
        if (line[s.side] === 'up') heard[s.side] = Date.now();
        if (Date.now() - heard[s.side] > DEAD_MS) { mine.end(null, ENDS.again); return; }
        s.hear(() => s.onmessage?.({ data: '!here' }));
      }
    },
  };
  for (const s of two) s.hear(() => s.onmessage?.({ data: '!ready' }));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  for (const k of ['setTimeout', 'setInterval']) { const real = globalThis[k]; vi.stubGlobal(k, (fn, ms) => real(as(on, fn), ms)); }
  vi.stubGlobal('location', { origin: 'https://game.test' });
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('crypto', { subtle: { digest: async () => new ArrayBuffer(32) } });
  line = { host: 'up', friend: 'up' };
  ends = {};
  pair = waiting = null;
  setInterval(() => pair?.tick(), HERE_MS);
  for (const side of ['host', 'friend']) {
    const end = ends[side] = { later: [], words: [], over: 0, shown: 0 };
    end.link = await ask(side, 'x'.repeat(16));
    end.link.onMessage = (m) => end.words.push(m.n);
    end.link.onClose = () => { end.over = Date.now(); };
  }
  await pass(3);
});
afterEach(() => { line = { host: 'up', friend: 'up' }; for (const { link } of Object.values(ends)) link.close(); vi.unstubAllGlobals(); vi.useRealTimers(); });
/** `s` seconds of both pages, noting when each first shows that the line is broken. */
async function pass(s) {
  for (let i = 0; i < s * 10; i++) { await vi.advanceTimersByTimeAsync(100); for (const e of Object.values(ends)) if (e.link.mending) e.shown ||= Date.now(); }
}
/** Back in front: one look of each timer first, and then all that came. */
function wake(side) { line[side] = 'up'; for (const fn of ends[side].later.splice(0)) fn(); }

it('one whose line is dead with nobody told is shown so at once and knows it is over about as soon as on a straight link; the host keeps their place for longer', async () => {
  const cut = Date.now();
  line.friend = 'dead';
  await pass(40);
  const { host, friend } = ends, after = (t) => (t - cut) / 1000;
  expect([after(friend.shown), after(host.shown)].every((s) => s > 5 && s < 11), `shown after ${after(friend.shown)} and ${after(host.shown)}`).toBe(true);
  expect(after(friend.over)).toBeGreaterThan(SILENT_MS / 1000);
  expect(after(friend.over)).toBeLessThan(SILENT_MS / 1000 + 5);
  expect(after(host.over)).toBeGreaterThan(25);
  expect(after(host.over)).toBeLessThan(31);
});

it.each([[20, 'goes on'], [40, 'is told within three seconds that it is over']])('a friend\'s phone that was in another app for %i s %s', async (away, what) => {
  line.friend = 'asleep';
  await pass(away);
  expect(ends.host.shown, 'the host is shown that they are not there').toBeGreaterThan(0);
  wake('friend');
  await pass(3);
  if (what !== 'goes on') { expect(ends.friend.over).toBeGreaterThan(0); return; }
  ends.friend.link.send({ t: 'n', n: 1 });
  await pass(1);
  expect([ends.host.words, ends.friend.over, ends.host.over, ends.host.link.mending, ends.friend.link.mending]).toEqual([[1], 0, 0, false, false]);
});

it('after a break the words of it come once and in order, and the way is as quick as it was', async () => {
  const { host, friend } = ends;
  const quick = friend.link.rtt;
  line.friend = 'dead';
  for (let n = 0; n < 9; n++) { friend.link.send({ t: 'n', n }); await pass(1); }
  line.friend = 'up';
  await pass(6);
  expect(host.words).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect(quick).toBeGreaterThan(0);
  expect(Math.max(friend.link.rtt, host.link.rtt)).toBeLessThan(quick * 3);
});

it('one who comes to the relay where nobody is knows that nobody was there', async () => {
  for (const { link } of Object.values(ends)) link.close();
  const link = await ask('host', 'y'.repeat(16));
  await pass(35);
  expect(link.alone).toBe(true);
});
