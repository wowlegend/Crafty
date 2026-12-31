import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCoopHandler, createRooms, MAX_FRIENDS } from '../../api/_coop/rooms.js';
import { memoryStore } from '../../scripts/dev/coopApi.mjs';
import { answerKnock, closeRoom, inviteLink, knock, normalizeCode, openRoom, pollRoom, renewRoom, waitAnswer } from './signal.js';

const OFFER = 'v=0\r\ns=offer\r\n';
const ANSWER = 'v=0\r\ns=answer\r\n';
const name = { first: 1, second: 2, colour: 3 };
const SITE = 'https://game.test';

let requests;
beforeEach(() => {
  requests = [];
  const store = memoryStore();
  const handle = createCoopHandler({ rooms: createRooms({ store, sleep: async () => {} }), limit: () => true });
  vi.stubGlobal('location', { origin: SITE });
  vi.stubGlobal('fetch', async (path, init) => {
    requests.push(init);
    return handle(new Request(SITE + path, { ...init, headers: { ...init.headers, origin: SITE } }));
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('meeting a friend', () => {
  it('carries the offer to the host and the answer back', async () => {
    const room = await openRoom();
    const ticket = await knock(room.code.toLowerCase(), { name, offer: OFFER });
    expect(await waitAnswer(ticket)).toEqual({ state: 'waiting' });
    const [k] = await pollRoom(room);
    expect(k).toMatchObject({ name, offer: OFFER });
    await answerKnock(room, k, ANSWER);
    expect(await waitAnswer(ticket)).toEqual({ state: 'answer', sdp: ANSWER });
  });

  it('turns a friend away', async () => {
    const room = await openRoom();
    const ticket = await knock(room.code, { name, offer: OFFER });
    await answerKnock(room, (await pollRoom(room))[0], null);
    expect(await waitAnswer(ticket)).toEqual({ state: 'refused' });
  });

  it('does not show a knock again once it is answered, though the service still lists it', async () => {
    const room = await openRoom();
    await knock(room.code, { name, offer: OFFER });
    const [k] = await pollRoom(room);
    const served = globalThis.fetch;
    await answerKnock(room, k, ANSWER);
    vi.stubGlobal('fetch', async () => Response.json({ knocks: [k] }));
    expect(await pollRoom(room)).toEqual([]);
    vi.stubGlobal('fetch', served);
  });

  it('closes with a request that outlives the page, and never throws', async () => {
    const room = await openRoom();
    await closeRoom(room);
    expect(requests.at(-1).keepalive).toBe(true);
    await expect(renewRoom(room)).rejects.toMatchObject({ kind: 'gone' });
    vi.stubGlobal('fetch', async () => { throw new TypeError('no network'); });
    await expect(closeRoom(room)).resolves.toBeUndefined();
  });
});

describe('what goes wrong', () => {
  it('says gone for a room that is not there and for something that is no code', async () => {
    await expect(knock('CCCCCC', { name, offer: OFFER })).rejects.toMatchObject({ kind: 'gone' });
    await expect(knock('hello', { name, offer: OFFER })).rejects.toMatchObject({ kind: 'gone' });
  });

  it('says busy when as many friends as may come are at the door', async () => {
    const { code } = await openRoom();
    for (let i = 0; i < MAX_FRIENDS; i++) await knock(code, { name, offer: OFFER });
    await expect(knock(code, { name, offer: OFFER })).rejects.toMatchObject({ kind: 'busy' });
  });

  it.each([
    ['no network', async () => { throw new TypeError('failed'); }],
    ['a page where the service should be', async () => new Response('<!doctype html>', { status: 200 })],
    ['a missing service', async () => new Response('not found', { status: 404 })],
    ['a service that is down', async () => Response.json({ error: 'down' }, { status: 503 })],
  ])('says offline for %s', async (_, answer) => {
    vi.stubGlobal('fetch', answer);
    await expect(openRoom()).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('the code a friend types', () => {
  it('reads one however it was written, and nothing else', () => {
    for (const text of ['CDF234', 'cdf 234', ' cdf-234\n', 'c d f\u2013234']) expect(normalizeCode(text)).toBe('CDF234');
    for (const text of ['https://game.test/?join=CDF234', 'Come and play! https://game.test/?a=1&join=cdf234#x see you']) expect(normalizeCode(text)).toBe('CDF234');
    for (const text of ['', null, undefined, 'CDF23', 'CDF2345', 'ABOUT1', '<b>CDF', 'https://game.test/?join=', 'https://game.test/CDF234']) expect(normalizeCode(text)).toBe(null);
  });

  it('goes in a link', () => { expect(inviteLink('CDF234')).toBe('https://game.test/?join=CDF234'); });
});
