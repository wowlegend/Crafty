// @vitest-environment jsdom
// Coming in and being kept out: whole browsers, each its own copy of the game's modules, over the real invite service
// (api/_coop/rooms.js) with its store in memory. Only the wire between them is made here: WebRTC is the browser's.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCoopHandler, createRooms } from '../../api/_coop/rooms.js';
import { memoryStore } from '../../scripts/dev/coopApi.mjs';

const wires = vi.hoisted(() => ({ n: 0, ends: new Map(), hostSilent: false, straight: true, relay: 'open', relays: new Map() }));
const ends = vi.hoisted(() => ({ make: null }));
vi.mock('./link.js', () => {
  const SDP = 'v=0\r\ns=';
  const end = () => {
    const l = { rtt: 0, toldAt: -Infinity, onMessage: null, onFast: null, onClose: null, closed: false, other: null, sendFast() {} };
    let early = [];
    let hear = null;
    Object.defineProperty(l, 'onMessage', { get: () => hear, set: (fn) => { hear = fn; while (hear && early.length) hear(early.shift()); } });
    l.take = (m) => { if (hear) hear(m); else early.push(m); };
    l.send = (m) => { const o = l.other; if (!l.closed && o) queueMicrotask(() => o.take(JSON.parse(JSON.stringify(m)))); };
    // One that never opened closes alone: nobody is told.
    l.close = () => { for (const e of l.isUp ? [l, l.other] : [l]) if (!e.closed) { e.closed = true; e.onClose?.(); } };
    l.open = new Promise((done) => { l.up = () => { l.isUp = true; done(); }; });
    return l;
  };
  ends.make = end;
  return {
    offerLink: async () => { const link = end(); const id = (wires.n += 1); wires.ends.set(id, link); return { offer: `${SDP}${id}`, link, accept: async () => { if (wires.straight && !link.closed && !link.other.closed) { link.up(); link.other.up(); } } }; },
    answerLink: async (_, offer) => { const link = end(); if (wires.hostSilent) link.send = () => {}; link.other = wires.ends.get(Number(offer.slice(SDP.length))); link.other.other = link; return { answer: SDP, link }; },
  };
});

/** The relay: the two who come about one knock within half a minute are joined, unless there is none to be had. */
vi.mock('./relay.js', () => ({
  relayLink: (code, id, side) => {
    const link = ends.make(), there = wires.relays.get(id);
    if (wires.relay !== 'open') { queueMicrotask(() => { link.spent = wires.relay === 'spent'; link.close(); }); return link; }
    if (!there || there.side === side || there.link.closed) {
      wires.relays.set(id, { link, side });
      setTimeout(() => { if (!link.isUp) { link.alone = true; link.close(); } }, 30_000);
      return link;
    }
    link.other = there.link; there.link.other = link;
    link.up(); there.link.up();
    return link;
  },
}));

const realTurn = setImmediate;
/** Let `ms` pass, with real turns between for what the fake clock does not hold: a request's body is read as a stream. */
async function pass(ms) {
  for (let t = 0; t < ms; t += 250) { for (let i = 0; i < 4; i++) await new Promise((next) => { realTurn(next); }); await vi.advanceTimersByTimeAsync(250); }
}

const opened = [], marks = [];
let calls, answers;
async function browser(name) {
  vi.resetModules();
  localStorage.clear(); // another computer
  const s = await import('./session.ts');
  const { worldNow, tickWorldClock } = await import('../game/worldClock.js');
  const { useGameStore } = await import('../store/useGameStore');
  s.setCard({ name, colour: name[0] });
  const b = { ...s, worldNow, tickWorldClock, store: useGameStore, coop: () => s.useCoop.getState() };
  b.who = `browser-of-${String(name[0]).padStart(5, '0')}`;
  b.join = () => { localStorage.setItem('crafty.friendWho', b.who); b.home = null; b.visit = s.joinWorld(host.coop().code).then((v) => { b.home = v; v?.enter(); return v; }); return b.visit; };
  opened.push(b);
  return b;
}
const names = (b) => b.coop().friends.map((f) => f.name[0]);
const atTheDoor = () => host.coop().requests.map((r) => [r.name[0], r.refused]);
const comeIn = async (b) => { b.join(); await pass(3000); host.letIn(host.coop().requests[0].id); await pass(3000); };

let host;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  calls = [];
  answers = null;
  wires.hostSilent = false;
  wires.straight = true;
  wires.relay = 'open';
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_, bytes) => new Uint8Array(createHash('sha256').update(bytes).digest()).buffer); // the page's own runs on a thread beside the clock
  const handle = createCoopHandler({ rooms: createRooms({ store: memoryStore(), sleep: async () => {} }), limit: () => true });
  vi.stubGlobal('fetch', async (path, init) => {
    const { op, who } = JSON.parse(init.body);
    calls.push(op);
    if (op === 'knock') marks.push(who);
    const said = answers?.(op);
    if (said) throw said;
    return handle(new Request(`https://game.test${path}`, { method: 'POST', body: init.body, headers: { origin: 'https://game.test' } }));
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  host = await browser([0, 0]);
  host.openWorld();
  await pass(1000);
});
afterEach(() => {
  for (const b of opened.splice(0)) { b.leaveWorld(); b.closeWorld(); b.giveUp(); }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('a friend asked to leave cannot knock again with the code they have; with a new one they can, and who is in stays', async () => {
  const [otter, fox] = [await browser([1, 1]), await browser([2, 2])];
  await comeIn(otter);
  await comeIn(fox);
  expect(names(host)).toEqual([1, 2]);

  host.removeFriend(host.coop().friends[0].id);
  await pass(1000);
  expect(names(host)).toEqual([2]);
  expect(otter.coop().problem).toBe('removed');
  otter.useCoop.setState({ role: 'solo', status: 'idle' }); // their page loads again
  const heard = host.coop().news;
  otter.join();
  await pass(6000);
  expect(otter.coop().problem).toBe('refused');
  expect(host.coop().news, 'the host hears nothing of it').toBe(heard);

  const old = host.coop().code;
  await host.newCode();
  await pass(1000);
  expect(host.coop().code).not.toBe(old);
  expect([names(host), fox.coop().problem]).toEqual([[2], null]);
  otter.join();
  await pass(3000);
  expect(atTheDoor()).toEqual([[1, false]]);
});

it.each([[15, true], [13 * 60, false]])('a host whose page stood still for %i minutes: the link they sent opens their world again is %s, else they are told of the new one', async (minutes, same) => {
  const { code } = host.coop(), told = [], otter = await browser([1, 1]);
  host.store.setState({ addNotification: (key) => told.push(key) });
  vi.setSystemTime(Date.now() + minutes * 60_000);
  await pass(8000);
  expect(host.coop().code === code).toBe(same);
  expect(told).toEqual(same ? [] : ['coop.newCode.ranOut']);
  otter.join();
  await pass(5000);
  expect(atTheDoor()).toEqual([[1, false]]);
});

it.each(['closeWorld', 'newCode'])('a host back after a quarter of an hour who presses %s while the page looks at its door: the old code is shut for good', async (press) => {
  const { code } = host.coop(), knock = () => fetch('/api/coop', { body: JSON.stringify({ op: 'knock', code, name: { first: 1, second: 1, colour: 0 }, offer: 'v=0\r\ns=9' }) }).then((r) => r.status);
  expect(await knock(), 'SETUP: it was open').toBe(200);
  vi.setSystemTime(Date.now() + 15 * 60_000);
  answers = () => new TypeError('Failed to fetch'); // the page is awake before the phone has a line
  await pass(3000);
  answers = (op) => { if (op === 'poll') { answers = null; queueMicrotask(() => host[press]()); } return null; };
  await pass(10_000);
  expect(answers, 'SETUP: the page looked').toBeNull();
  expect(host.coop().code).not.toBe(code);
  expect(await knock()).toBe(404);
});

it('someone turned away may ask once more, and then no longer', async () => {
  const otter = await browser([1, 1]);
  for (const again of [false, true]) {
    otter.join();
    await pass(3000);
    expect(atTheDoor()).toEqual([[1, again]]);
    host.turnAway(host.coop().requests[0].id);
    await pass(3000);
    expect(otter.coop().problem).toBe('refused');
  }
  otter.setCard({ name: [9, 9] });
  otter.join();
  await pass(6000);
  expect([atTheDoor(), otter.coop().problem], 'under another name too').toEqual([[], 'refused']);
});

it('a no that did not reach the service is said again, and costs the friend nothing more', async () => {
  const otter = await browser([1, 1]);
  otter.join();
  await pass(3000);
  answers = (op) => (op === 'answer' ? new TypeError('no network') : null);
  host.turnAway(host.coop().requests[0].id);
  await pass(3000);
  answers = null;
  expect([otter.coop().status, atTheDoor()]).toEqual(['asking', []]);
  await pass(5000);
  expect(otter.coop().problem).toBe('refused');
  otter.join();
  await pass(3000);
  expect(atTheDoor()).toEqual([[1, true]]);
  host.letIn(host.coop().requests[0].id); // welcome after all
  await pass(3000);
  otter.leaveWorld();
  otter.useCoop.setState({ role: 'solo', status: 'idle' });
  otter.join();
  await pass(3000);
  expect(atTheDoor(), 'the next no is a first one').toEqual([[1, false]]);
});

it('a friend whose page died comes back into a full world and takes their own place, and nobody else can', async () => {
  const [a, b, c, d, late] = [await browser([1, 1]), await browser([2, 2]), await browser([3, 3]), await browser([5, 5]), await browser([4, 4])];
  for (const x of [a, b, c, d]) await comeIn(x);
  const back = await browser([1, 1]); // the same browser, a new page: the old one said nothing, and its link still stands here
  late.join();
  await pass(5000);
  expect([atTheDoor(), late.coop().problem]).toEqual([[], 'full']);
  back.join();
  await pass(5000);
  expect([atTheDoor(), names(host)], 'in again, with nobody asked').toEqual([[], [2, 3, 5, 1]]);
  expect(back.coop().status).toBe('loading');
});

it('a friend whose line breaks while the world still loads is let in again with nobody asked, and shows no two hosts the same mark', async () => {
  const otter = await browser([1, 1]);
  await comeIn(otter);
  wires.ends.get(wires.n).close();
  await pass(500);
  expect(names(host), 'SETUP: their line did not break').toEqual([]);
  const back = await browser([1, 1]);
  back.join();
  await pass(5000);
  expect([atTheDoor(), names(host)]).toEqual([[], [1]]);

  await host.newCode();
  await pass(1000);
  const [told] = marks.splice(0).slice(-1);
  const other = await browser([1, 1]);
  other.join();
  await pass(3000);
  expect([atTheDoor(), marks.length, marks[0] === told]).toEqual([[[1, false]], 1, false]);
});

it('a friend whose host has a new code since is known by the one they came in by, and walks in unasked', async () => {
  const otter = await browser([1, 1]);
  await comeIn(otter);
  const old = host.coop().code;
  await host.newCode();
  await pass(1000);
  wires.ends.get(wires.n).close();
  await pass(500);
  const back = await browser([1, 1]);
  localStorage.setItem('crafty.friendWho', back.who);
  back.joinWorld(host.coop().code, true, old).then((v) => v?.enter());
  await pass(5000);
  expect([atTheDoor(), names(host)]).toEqual([[], [1]]);
});

it('a full world says so to whoever knocks, and takes their card down', async () => {
  const [a, b, d, c, late] = [await browser([1, 1]), await browser([2, 2]), await browser([5, 5]), await browser([3, 3]), await browser([4, 4])];
  for (const x of [a, b, d]) await comeIn(x);
  c.join();
  await pass(500);
  late.join();
  await pass(3000);
  host.letIn(host.coop().requests.find((r) => r.name[0] === 3).id);
  await pass(6000);
  expect([atTheDoor(), late.coop().problem, host.coop().news.kind]).toEqual([[], 'full', 'noRoom']);
  late.join();
  await pass(6000);
  expect([atTheDoor(), late.coop().problem]).toEqual([[], 'full']);
  a.leaveWorld();
  late.join();
  await pass(3000);
  expect(atTheDoor(), 'a place came free').toEqual([[4, false]]);
});

it('checks that fail while a friend waits do not lose them their place at the door', async () => {
  const otter = await browser([1, 1]);
  otter.join();
  await pass(3000);
  const [{ id }] = host.coop().requests;
  answers = (op) => (op === 'wait' ? new TypeError('no network') : null);
  await pass(8000);
  answers = null;
  expect([otter.coop().status, host.coop().requests[0].id]).toEqual(['asking', id]);
  host.letIn(id);
  await pass(3000);
  expect(names(host)).toEqual([1]);

  const fox = await browser([2, 2]);
  fox.join();
  await pass(3000);
  answers = (op) => (op === 'wait' ? new TypeError('no network') : null);
  await pass(30000);
  expect(fox.coop(), 'a service that stays away is said to be away').toMatchObject({ status: 'idle', problem: 'offline' });
});

it('a friend nobody lets in is told that nobody came, not that the code is bad', async () => {
  const otter = await browser([1, 1]);
  otter.join();
  await pass(4 * 60_000);
  expect([otter.coop().status, atTheDoor()]).toEqual(['asking', [[1, false]]]);
  await pass(2 * 60_000);
  expect([otter.coop().problem, atTheDoor()]).toEqual(['noanswer', []]);
});

it('a friend who stops waiting is gone from the door', async () => {
  const otter = await browser([1, 1]);
  otter.join();
  await pass(3000);
  expect(atTheDoor()).toHaveLength(1);
  otter.giveUp();
  await pass(3000);
  expect(atTheDoor()).toEqual([]);
  expect(calls.filter((op) => op === 'leave')).toHaveLength(1);
});

// A phone: the friend knocks and goes back to the chat to say so. Their page stands still, and what it asked last is answered when they are back.
it.each([[10, true], [35, false], [100, false], [400, false]])('a friend who was in another app for %i s when the host let them in: straight in is %s, else they knock again, and nobody blames the networks', async (away, straightIn) => {
  const otter = await browser([1, 1]), told = [];
  host.useCoop.subscribe(({ news }, was) => { if (news !== was.news) told.push(news.kind); });
  otter.join();
  await pass(3000);
  const real = globalThis.fetch;
  let back;
  const asleep = new Promise((done) => { back = done; });
  vi.stubGlobal('fetch', async (path, init) => { if (JSON.parse(init.body).op === 'wait') await asleep; return real(path, init); });
  await pass(2500);
  host.letIn(host.coop().requests[0].id);
  await pass(away * 1000);
  vi.stubGlobal('fetch', real);
  back();
  await pass(7000);
  if (!straightIn) {
    expect(atTheDoor()).toEqual([[1, false]]);
    host.letIn(host.coop().requests[0].id);
    await pass(3000);
  }
  expect([names(host), otter.coop().status, otter.coop().problem]).toEqual([[1], 'loading', null]);
  await pass(60_000);
  // One who is back before the host's end gave up was never away for the host; one who is not is not at the door.
  expect(told.filter((kind) => kind !== 'knock')).toEqual(away > 50 ? ['wentAway'] : []);
});

it('a friend whose host goes away while the world is on its way is told at once', async () => {
  const otter = await browser([1, 1]);
  otter.join();
  await pass(3000);
  wires.hostSilent = true;
  host.letIn(host.coop().requests[0].id);
  await pass(3000);
  expect(otter.coop().status).toBe('linking');
  wires.ends.get(wires.n).other.close();
  await pass(500);
  expect(otter.coop()).toMatchObject({ status: 'idle', problem: 'lost' });
});

it('two whose networks let no straight link through meet by the relay, and the host is asked once', async () => {
  wires.straight = false;
  const otter = await browser([1, 1]);
  otter.join();
  await pass(3000);
  host.letIn(host.coop().requests[0].id);
  const asked = host.coop().news;
  await pass(30_000);
  expect([names(host), host.coop().requests, otter.coop().status]).toEqual([[1], [], 'loading']);
  expect(host.coop().news).toBe(asked);
});

it.each([['spent', 'relay', 'spent'], ['shut', 'link', 'missed']])('with the relay %s, both are told that they could not meet, and why', async (relay, problem, news) => {
  Object.assign(wires, { straight: false, relay });
  const otter = await browser([1, 1]);
  await comeIn(otter);
  await pass(30_000);
  expect([names(host), host.coop().news.kind, otter.coop().status, otter.coop().problem]).toEqual([[], news, 'idle', problem]);
});

it.each([
  ['land', './sameGame.ts', () => ({ gameMark: () => 'another land' })],
  // Each move is told by its place in the sorted names, so one more would show every one after it as its neighbour.
  ['moves', '../fight/moves/shapes.ts', async (real) => { const old = await real(); return { ...old, HERO_SHAPES: { ...old.HERO_SHAPES, bow: {} } }; }],
])('two versions of the game with different %s do not share a world, and both are told why', async (_, file, changed) => {
  vi.doMock(file, changed);
  const otter = await browser([1, 1]);
  vi.doUnmock(file);
  await comeIn(otter);
  expect([names(host), host.coop().news.kind, otter.coop().problem]).toEqual([[], 'version', 'version']);
});

it('the world and its clock go on for a friend while the host looks at another tab, and stand still when nobody is here', async () => {
  const otter = await browser([1, 1]);
  host.store.setState({ gameStarted: true, isAlive: true });
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await pass(1000);
  host.tickWorldClock(); // the last frame drawn
  const alone = host.worldNow();
  await pass(5000);
  expect(host.worldNow(), 'nobody is here').toBe(alone);
  await comeIn(otter);
  const at = host.worldNow();
  await pass(50_000);
  expect(host.worldNow() - at).toBeGreaterThan(49_000);
});
