// @vitest-environment jsdom
// Two browsers whose networks let no straight link through: the friend comes back by the relay, and the host, who let
// them in once, is not asked again. The service is the real one; the links are stood in for.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCoopHandler, createRooms } from '../../api/_coop/rooms.js';
import { memoryStore } from '../../scripts/dev/coopApi.mjs';

const SITE = 'https://game.test';
const RELAY = { urls: ['turn:relay.test'], username: 'u', credential: 'c' };
const used = []; // what each link was made with

vi.mock('../../src/net/link.ts', () => {
  const byRelay = (ice) => ice.some((s) => s.username);
  const wires = new Map(); // offer -> the friend's end
  let n = 0;
  const end = () => ({ rtt: 0, toldAt: 0, onMessage: null, onFast: null, onClose: null, sendFast() {}, close() {}, open: null });
  const join = (a, b) => { a.send = (m) => queueMicrotask(() => b.onMessage?.(structuredClone(m))); b.send = (m) => queueMicrotask(() => a.onMessage?.(structuredClone(m))); };
  return {
    offerLink: async (ice) => {
      const link = end();
      let up;
      link.open = new Promise((ok) => { up = ok; });
      const offer = `v=0\r\ns=${n += 1}\r\n`;
      wires.set(offer, { link, ice, up });
      return { offer, link, accept: async () => {} };
    },
    answerLink: async (ice, offer) => {
      const link = end(), friend = wires.get(offer);
      used.push([byRelay(friend.ice), byRelay(ice)]);
      join(link, friend.link);
      link.open = new Promise((ok) => { if (byRelay(friend.ice)) { ok(); friend.up(); } });
      return { answer: `v=0\r\ns=answer\r\n`, link };
    },
  };
});

/** One browser: its own copy of the game's modules. */
async function browser() {
  vi.resetModules();
  const [session, { useGameStore }] = await Promise.all([import('../../src/net/session.ts'), import('../../src/store/useGameStore.jsx')]);
  useGameStore.setState({ gameCamera: { position: { x: 0, y: 40, z: 0 }, rotation: { x: 0, y: 0 } }, gameStarted: true });
  return session;
}

let mintTurn;
beforeEach(() => {
  used.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const handle = createCoopHandler({ rooms: createRooms({ store: memoryStore(), sleep: async () => {}, mintTurn: (ttl) => mintTurn(ttl) }), limit: () => true });
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_, bytes) => bytes.buffer); // the real one runs on a thread of its own
  vi.stubGlobal('fetch', async (path, init) => handle(new Request(SITE + path, { method: init.method, body: init.body, headers: { ...init.headers, origin: SITE } })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const realTurn = setImmediate; // a request's body is read as a stream, which the fake clock does not hold
async function until(done, ms) {
  for (let t = 0; t < ms && !done(); t += 250) { await vi.advanceTimersByTimeAsync(250); for (let i = 0; i < 4; i++) await new Promise((next) => { realTurn(next); }); }
}

async function visit() {
  const host = await browser(), guest = await browser();
  await Promise.all([host.openWorld(), until(() => host.useCoop.getState().code, 2000)]);
  const { code } = host.useCoop.getState();
  let world;
  guest.joinWorld(code).then((w) => { world = w; });
  let asked = 0;
  host.useCoop.subscribe((s, was) => { if (s.requests.length > was.requests.length) { asked += 1; host.letIn(s.requests[0].id); } });
  await until(() => world !== undefined, 90_000);
  const news = host.useCoop.getState().news?.kind;
  await until(() => false, 26_000);
  const after = { asked, world, problem: guest.useCoop.getState().problem, friends: host.useCoop.getState().friends.length, missed: news === 'missed' || host.useCoop.getState().news?.kind === 'missed' };
  host.closeWorld();
  return after;
}

it('comes back by the relay, asked for once', async () => {
  mintTurn = vi.fn(async () => [RELAY]);
  const { asked, world, friends, missed } = await visit();
  expect(used).toEqual([[false, false], [true, true]]);
  expect(mintTurn).toHaveBeenCalledTimes(1);
  expect([asked, friends, missed, !!world]).toEqual([1, 1, false, true]);
});

it('is told plainly when there is no relay to be had', async () => {
  mintTurn = async () => { throw new Error('no'); };
  const { asked, world, problem, friends, missed } = await visit();
  expect([asked, world, problem, friends, missed]).toEqual([1, null, 'link', 0, true]);
});
