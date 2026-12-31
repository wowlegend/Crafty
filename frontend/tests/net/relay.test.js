// @vitest-environment node
// The way round (src/net/relay.ts and api/_coop/relay.js) over real sockets: two browsers' ends in this process, and the
// server that carries them, which may die, turn them out or run dry while they talk.
import http from 'node:http';
import net from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket as Socket } from 'ws';
import { SHARE_BYTES } from '../../api/_coop/rooms.js';
import { ENDS } from '../../api/_coop/relayEnds.js';
import { onUpgrade } from '../../api/_coop/relay.js';
import { relayLink } from '../../src/net/relay.ts';

const CODE = 'CDF234', ID = 'x'.repeat(16), HOME = '203.0.113.7';
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** Real sockets have no clock to step: as long as it takes, up to the test's own time. */
const until = async (done) => { while (!done()) await sleep(5); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
vi.setConfig({ testTimeout: 30_000 });
let origin, stopping, shares, servers, sockets, links;
let rooms, no, address;

/** Another server behind the same address, as the host's site has several. */
function serve(lives) {
  const carry = onUpgrade({ rooms, limit: () => true, lives });
  servers.push(carry);
  return carry;
}
let pick;
beforeEach(async () => {
  shares = Infinity; no = null; address = HOME;
  servers = []; links = []; sockets = [];
  rooms = { mayMeet: async ({ code, id }) => code === CODE && id === ID, met: vi.fn(async () => {}), over: () => shares < 0, takeShare: vi.fn(async () => { await sleep(5); return no ?? ((shares -= 1) >= 0 ? 'taken' : 'full'); }) };
  pick = () => servers[0];
  const server = http.createServer();
  server.on('upgrade', (req, socket, head) => { sockets.push(socket); req.headers['x-real-ip'] = address; pick()(req, socket, head); });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  origin = `http://127.0.0.1:${server.address().port}`;
  stopping = () => new Promise((done) => { for (const s of sockets) s.destroy(); server.close(done); });
  vi.stubGlobal('location', { origin });
  vi.stubGlobal('WebSocket', class extends Socket { constructor(url) { super(url, { origin, headers: { host: new URL(origin).host } }); this.on('error', () => {}); } });
});
afterEach(async () => { for (const l of links) l.close(); vi.unstubAllGlobals(); vi.restoreAllMocks(); await stopping(); });

/** One side: what it heard, and how it ended. */
function side(name) {
  const link = relayLink(CODE, ID, name);
  const end = { link, words: [], states: [], closed: false };
  link.onMessage = (m) => end.words.push(m.n);
  link.onFast = (buf) => end.states.push(new Uint8Array(buf)[0]);
  link.onClose = () => { end.closed = true; };
  links.push(link);
  return end;
}
async function both() {
  const host = side('host'), friend = side('friend');
  await Promise.all([host.link.open, friend.link.open]);
  return { host, friend };
}
/** Each says a number every 5 ms until `stop()`, which answers how many. */
function talk({ host, friend }) {
  let n = 0;
  const timer = setInterval(() => { for (const { link } of [host, friend]) link.send({ t: 'n', n }); n += 1; }, 5);
  return () => { clearInterval(timer); return Array.from({ length: n }, (_, i) => i); };
}

describe('two who meet by the relay', () => {
  it('hear every word in order, long ones too, and the states; and one goodbye ends it for both', async () => {
    serve();
    const { host, friend } = await both();
    const long = 'é'.repeat(100_000);
    let heard = null;
    const words = friend.link.onMessage;
    friend.link.onMessage = (m) => { if (m.long) heard = m.long; else words(m); };
    host.link.send({ t: 'n', n: 1 });
    host.link.send({ t: 'n', long });
    host.link.send({ t: 'n', n: 2 });
    host.link.sendFast(new Uint8Array([7, 8]).buffer);
    friend.link.send({ t: 'n', n: 3 });
    await until(() => heard && friend.states.length && friend.words.length === 2 && host.words.length);
    expect([friend.words, friend.states, host.words, heard === long]).toEqual([[1, 2], [7], [3], true]);
    host.link.close();
    await until(() => friend.closed);
    expect(friend.link.spent).toBeFalsy();
  });

  it('go on in the next server when the time of this one is up, and lose nothing', async () => {
    serve(400);
    const two = await both();
    const stop = talk(two);
    await sleep(1500);
    expect(sockets.length, 'it did turn').toBeGreaterThan(5);
    const all = stop();
    await until(() => same([two.host.words, two.friend.words], [all, all]));
    expect(two.host.closed || two.friend.closed).toBe(false);
  });

  it('lose nothing when the server dies in the middle of a word', async () => {
    serve();
    const two = await both();
    const stop = talk(two);
    for (let i = 0; i < 3; i++) { await sleep(500); for (const s of sockets.splice(0)) s.destroy(); }
    const all = stop();
    await until(() => same([two.host.words, two.friend.words], [all, all]));
  });

  // A phone that leaves the Wi-Fi: its browser knows, and neither the server nor the friend is told.
  it('lose nothing when one side\'s line is cut and nobody else hears of it', async () => {
    serve();
    const cables = [];
    const cable = net.createServer((near) => {
      const far = net.connect(Number(new URL(origin).port), '127.0.0.1');
      near.pipe(far, { end: false }); far.pipe(near);
      for (const s of [near, far]) { s.on('error', () => {}); sockets.push(s); }
      cables.push({ near, far });
    });
    await new Promise((done) => { cable.listen(0, '127.0.0.1', done); });
    const straight = globalThis.WebSocket;
    vi.stubGlobal('WebSocket', class extends straight { constructor(url) { super(url.replace(/:\d+/, `:${cable.address().port}`)); } });
    const two = await both();
    const stop = talk(two);
    await sleep(300);
    cables[0].far.unpipe(); cables[0].near.unpipe(); cables[0].near.destroy(); // the host's, the server's end still open
    await sleep(4000);
    const all = stop();
    await until(() => same([two.host.words, two.friend.words], [all, all]) || two.host.closed || two.friend.closed);
    expect([two.host.closed, two.friend.closed]).toEqual([false, false]);
    expect(rooms.takeShare, 'they go on with the share they had').toHaveBeenCalledTimes(1);
    cable.close();
  });

  it('find each other though they land in two servers', async () => {
    serve(); serve();
    let n = 0;
    pick = () => servers[(n += 1) < 4 ? n % 2 : 0];
    await both();
    expect(n).toBeGreaterThan(3);
  });

  it('try again when the store could not say whether one was let in', async () => {
    serve();
    let looks = 0;
    const { mayMeet } = rooms;
    rooms.mayMeet = async (knock) => { if ((looks += 1) === 2) throw new Error('a bad moment'); return mayMeet(knock); };
    const { host, friend } = await both();
    expect([looks > 2, host.closed, friend.closed]).toEqual([true, false, false]);
  });

  it('and it says so: nobody is told that the other was not there', async () => {
    serve();
    rooms.mayMeet = async () => { throw new Error('a bad moment'); };
    const ws = new Socket(`${origin}/api/relay`, { origin });
    ws.on('open', () => ws.send(JSON.stringify({ code: CODE, id: ID, side: 'host' })));
    expect(await new Promise((done) => { ws.on('close', (code, why) => done([code, String(why)])); })).toEqual([ENDS.again, 'down']);
  });

  it('go on with the share they have though it was the day\'s last and the phone of one is on another network now', async () => {
    serve();
    shares = 1;
    const two = await both();
    rooms.over = () => true;
    address = '192.0.2.55';
    for (const s of sockets.splice(0)) s.destroy();
    const stop = talk(two);
    await until(() => two.friend.words.length || two.friend.closed);
    const all = stop();
    await until(() => same([two.host.words, two.friend.words], [all, all]) || two.host.closed);
    expect([two.host.closed, two.friend.closed]).toEqual([false, false]);
  });

  // The store swallows a write that fails. What let them in is gone after two minutes, long before the first server is.
  it('go on in the next server though the note that they met was lost', async () => {
    serve(1000);
    let letIn = true, notes = 0;
    rooms.mayMeet = async () => letIn || notes > 1;
    rooms.met = async () => { notes += 1; };
    const { host, friend } = await both();
    letIn = false;
    await until(() => notes > 3 || host.closed); // two at each meeting
    expect([host.closed, friend.closed]).toEqual([false, false]);
  });
});

describe('a friend who says nothing', () => {
  /** A browser whose page says its first word and no other; `alive`: the browser answers for it. */
  const mute = async (alive) => {
    const ws = new Socket(`${origin}/api/relay`, { origin, autoPong: alive });
    ws.on('error', () => {});
    await new Promise((done) => { ws.on('open', done); });
    ws.send(JSON.stringify({ code: CODE, id: ID, side: 'friend' }));
    return ws;
  };
  it('is waited for while their browser answers: a slow computer builds its world', async () => {
    serve();
    const ws = await mute(true), host = side('host');
    await host.link.open;
    await sleep(9000);
    expect([ws.readyState, sockets.length, host.closed]).toEqual([Socket.OPEN, 2, false]);
    ws.terminate();
  });

  it('is gone when it does not, and the host looks for them again', async () => {
    serve();
    const ws = await mute(false), host = side('host');
    await host.link.open;
    await until(() => sockets.length > 2);
    expect(ws.readyState).toBeGreaterThan(Socket.OPEN);
  });
});

describe('what the relay will not do', () => {
  /** A socket of nobody's game: how it is closed. */
  const stranger = (hello, then, from = origin) => new Promise((done) => {
    const ws = new Socket(`${origin}/api/relay`, { origin: from });
    ws.on('open', () => { ws.send(hello); then?.(ws); });
    ws.on('close', (code) => done(code));
    ws.on('unexpected-response', (_, res) => done(res.statusCode));
    ws.on('error', () => {});
  });
  const hello = (o) => JSON.stringify({ code: CODE, id: ID, side: 'host', ...o });

  it('carry anybody the host did not let in, or another site\'s page', async () => {
    serve();
    expect(await Promise.all([
      stranger(hello({ id: 'y'.repeat(16) })), stranger(hello({ side: 'x' })), stranger('hello'), stranger(Buffer.from([1])), stranger(hello(), null, 'https://elsewhere.test'),
      stranger(hello(), (ws) => { setTimeout(() => ws.send('early'), 200); }),
    ])).toEqual([ENDS.no, ENDS.no, ENDS.no, ENDS.no, 403, ENDS.no]);
  });

  it('open when the day is used up, and says so', async () => {
    serve();
    shares = 0;
    const host = side('host'), friend = side('friend');
    await until(() => host.closed && friend.closed);
    expect([host.link.spent, friend.link.spent]).toEqual([true, true]);
  });

  it('open for others once the day is used up, while two still have something left', async () => {
    serve();
    rooms.mayMeet = async () => true;
    const { host } = await both();
    rooms.over = () => true;
    expect(await stranger(hello({ id: 'y'.repeat(16) }))).toBe(ENDS.spent);
    expect(host.closed).toBe(false);
  });

  /** How much goes in and out of the server by a socket that sends without end for a second, and never answers a close. */
  async function flood(hello, frame) {
    const socket = net.connect(Number(new URL(origin).port), '127.0.0.1');
    socket.on('error', () => {}).resume(); // it hears the answers: they cost too
    const n = sockets.length;
    socket.write(`GET /api/relay HTTP/1.1\r\nHost: ${new URL(origin).host}\r\nOrigin: ${origin}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${'A'.repeat(22)}==\r\n\r\n`);
    await until(() => sockets.length > n);
    const word = Buffer.from(hello);
    socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | word.length, 0, 0, 0, 0]), word]));
    await sleep(100);
    const lots = Buffer.concat(Array(500).fill(frame));
    for (const end = Date.now() + 1000; Date.now() < end && !socket.destroyed;) { while (!socket.destroyed && socket.write(lots)) { /* more */ } await sleep(1); }
    const { bytesRead, bytesWritten } = sockets[n];
    socket.destroy();
    return bytesRead + bytesWritten;
  }
  const PONG = Buffer.concat([Buffer.from([0x8a, 0xfd, 0, 0, 0, 0]), Buffer.alloc(125)]);

  it('listen to one it has turned away', async () => {
    serve();
    expect(await flood('no hello', PONG)).toBeLessThan(400_000);
  });

  it('carry on uncounted what is no message', async () => {
    serve();
    shares = 1;
    const friend = side('friend');
    expect(await flood(hello(), PONG)).toBeLessThan(SHARE_BYTES + 800_000);
    friend.link.close();
  });

  it('answer a ping, which no browser sends: as much again would go out, and nobody counts it', async () => {
    serve();
    const ws = new Socket(`${origin}/api/relay`, { origin }), answered = vi.fn();
    ws.on('pong', answered);
    await new Promise((done) => { ws.on('open', done); });
    ws.ping();
    await sleep(100);
    expect([ws.readyState, answered.mock.calls.length]).toEqual([Socket.OPEN, 0]);
    ws.terminate();
  });

  it('hear anything more once the day is used up: it says so and is gone', async () => {
    serve();
    rooms.over = () => true;
    expect(await stranger(hello())).toBe(ENDS.spent);
    expect(await flood(hello(), PONG)).toBeLessThan(2000);
  });

  let ahead;
  const hurry = () => { const { now } = Date; ahead = 0; vi.spyOn(Date, 'now').mockImplementation(() => now() + ahead); };
  /** A socket that says nothing for so long. */
  const stand = async (ms) => {
    const ws = new Socket(`${origin}/api/relay`, { origin });
    await new Promise((done) => { ws.on('open', done); });
    ahead += ms;
    ws.close();
    await until(() => sockets.every((s) => s.destroyed));
  };
  it.each([
    ['time', () => stand(40_000)],
    ['bytes', async () => { for (let i = 0; i < 8; i++) await flood('no hello', PONG); }],
  ])('let an address have the %s of sockets in no pair for nothing: a share pays for them too', async (_, cost) => {
    serve();
    hurry();
    shares = 1;
    await cost();
    expect(rooms.takeShare).not.toHaveBeenCalled();
    expect(await stranger('no hello')).toBe(ENDS.no);
    expect(rooms.takeShare.mock.calls).toEqual([[[HOME]]]);
    for (let i = 0; i < 6; i++) await stand(50_000);
    expect(await stranger(hello()), 'and that one ends').toBe(ENDS.spent);
  });

  it('take more than the one share of two who had to look for each other', async () => {
    serve();
    hurry();
    for (let i = 0; i < 3; i++) {
      const host = side('host');
      await until(() => sockets.length === 2 * i + 1);
      await sleep(50);
      ahead += 25_000;
      const friend = side('friend');
      await Promise.all([host.link.open, friend.link.open]);
      host.link.close();
      await until(() => friend.closed && sockets.every((s) => s.destroyed));
    }
    expect(rooms.takeShare.mock.calls.every(([who]) => who.length === 2), 'none for one of them alone').toBe(true);
  });

  it('fall over when the store does', async () => {
    serve();
    const failed = vi.fn(), quiet = vi.spyOn(console, 'error').mockReturnValue(undefined);
    process.on('uncaughtException', failed).on('unhandledRejection', failed);
    const broken = () => { throw new Error('no store'); };
    Object.assign(rooms, { met: broken, takeShare: broken });
    expect(await Promise.all([stranger(hello()), stranger(hello({ side: 'friend' }))])).toEqual([ENDS.again, ENDS.again]);
    rooms.over = broken;
    expect(await stranger(hello())).toBe(1006);
    await sleep(50);
    process.off('uncaughtException', failed).off('unhandledRejection', failed);
    expect([failed.mock.calls.length, quiet.mock.calls.length]).toEqual([0, 1]);
  });

  it('fall over when somebody it turns away breaks off', async () => {
    serve();
    const failed = vi.fn();
    process.on('uncaughtException', failed);
    for (let i = 0; i < 60; i++) {
      const socket = net.connect(Number(new URL(origin).port), '127.0.0.1');
      socket.on('error', () => {});
      socket.write('GET /api/relay HTTP/1.1\r\nHost: a\r\nOrigin: https://b\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
      await sleep(2);
      socket.resetAndDestroy();
    }
    await sleep(50);
    process.off('uncaughtException', failed);
    expect(failed).not.toHaveBeenCalled();
  });

  it('end a game for one share that could not be counted: they try again', async () => {
    serve(3000);
    const two = await both();
    no = 'unkept';
    await until(() => rooms.takeShare.mock.calls.length > 2); // at the turn, and once more
    no = null;
    const stop = talk(two);
    await sleep(3000);
    const all = stop();
    await until(() => same([two.host.words, two.friend.words], [all, all]) || two.host.closed);
    expect([two.host.closed, two.friend.closed]).toEqual([false, false]);
  });

  it('carry a byte it has not counted: every share of both ways, and then no more', async () => {
    serve();
    shares = 2;
    const { host, friend } = await both();
    const said = 'x'.repeat(50_000), size = 50_000;
    let heard = 0;
    friend.link.onMessage = () => { heard += size; };
    // Never far ahead of the friend: on a machine that is busy with other tests the line would end with much of it still on the way, which is counted and not heard.
    for (let i = 0; i < 400 && !host.closed; i++) { host.link.send({ t: 'n', said }); if (i % 10 === 0) await sleep(5); if ((i + 1) * size - heard > 10 * size) await until(() => host.closed || (i + 1) * size - heard <= 5 * size); }
    await until(() => host.closed && friend.closed);
    expect([host.link.spent, friend.link.spent]).toEqual([true, true]);
    // In and out are both counted, so half of it is what the friend heard.
    expect(heard * 2).toBeLessThan(2 * SHARE_BYTES + 200_000);
    expect(heard * 2).toBeGreaterThan(1.6 * SHARE_BYTES);
    expect(rooms.takeShare.mock.calls.length).toBeLessThanOrEqual(4);
  });
});
