// session.js — opening a world to friends and joining one, from the first press to the last goodbye: the one place the
// interface reads (`useCoop`) and calls. The introductions go through net/signal.js, the links are net/link.js, and what
// happens once they are up is net/play.js.
import { create } from 'zustand';
import { useGameStore } from '../store/useGameStore';
import { buildSaveData, savePosition } from '../game/saveSchema.js';
import { deeds } from '../game/playerDeeds.js';
import { openRoom, renewRoom, pollRoom, answerKnock, closeRoom, knock, waitAnswer, iceServers, inviteLink, normalizeCode } from './signal.js';
import { offerLink, answerLink } from './link.js';
import { worldPart, readWorldPart } from './guestSave.js';
import { SHARED_STATE } from './shared.js';
import { cleanName, colourHex, randomName, COLOURS } from './names.js';
import { EMOTES } from './ui/emotes.js';
import { createPlay, MAX_PLAYERS } from './play.js';
import { setNetRole } from './role.js';
import { registerTestHook } from '../devtest/testBridge.js';

/** What both browsers must speak: a build that changes a message's meaning adds one, and the two are told to reload. */
export const SPEAKS = 2;
const POLL_MS = 2500;
const POLL_IDLE_MS = 8000; // after ten minutes with nobody at the door
const RENEW_MS = 4 * 60_000; // the service forgets a room ten minutes after it was last renewed
const LINK_MS = 20000;
const WAIT_MS = 5 * 60_000;
const CARD_KEY = 'crafty.friendCard';

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
const within = (promise, ms, why) => Promise.race([promise, sleep(ms).then(() => { throw new Error(why); })]);

function readCard() {
  try {
    const c = JSON.parse(localStorage.getItem(CARD_KEY) || 'null');
    if (c) return { name: cleanName(c.name), colour: Number.isInteger(c.colour) && COLOURS[c.colour] ? c.colour : 0 };
  } catch { /* unreadable: a new one */ }
  return { name: randomName(), colour: Math.floor(Math.random() * COLOURS.length) };
}

/**
 * What the screens show.
 *  - role: 'solo' | 'host' | 'guest'
 *  - status: 'idle' | 'opening' | 'open' (a host's world is open) | 'asking' (at a friend's door) | 'linking' | 'loading' |
 *    'playing' | 'ended'
 *  - problem: null, or why the last thing failed or ended: 'offline' | 'busy' | 'gone' | 'refused' | 'link' (the two
 *    networks would not connect) | 'version' | 'full' | 'lost' | 'closed' | 'removed'
 *  - card: this player's { name: [a, b], colour }; requests: who is at the door, { id, name, colour }
 *  - friends: { id, name, colour, level, here }; version: grows whenever that list does or changes
 */
export const useCoop = create(() => ({
  role: 'solo', status: 'idle', problem: null, code: null, link: null, card: readCard(), requests: [], friends: [], version: 0, news: null,
}));
const set = (p) => useCoop.setState(p);
const get = () => useCoop.getState();

let play = null;
let room = null;
const doors = new Map(); // knock id -> the knock, for the host

/** The running session, for the frame loop (net/ui/FriendsLayer.jsx). */
export const currentPlay = () => play;

// DEV-only: the friends' records and the link's delay, for tests/e2e/coop.spec.js.
if (import.meta.env.DEV) {
  registerTestHook('readWire', (id) => play?.link(id)?.wire());
  registerTestHook('readFriends', () => (play?.friends ?? []).map((f) => ({
    id: f.id, seen: f.seen, x: f.x, y: f.y, z: f.z, yaw: f.yaw, alive: f.alive, away: f.away, swings: f.swings, emote: f.emote?.kind ?? null, rtt: play.link(f.id)?.rtt ?? null,
  })));
}

/** Choose this player's name and colour. */
export function setCard({ name, colour }) {
  const card = { name: cleanName(name ?? get().card.name), colour: COLOURS[colour] ? colour : get().card.colour };
  set({ card });
  try { localStorage.setItem(CARD_KEY, JSON.stringify(card)); } catch { /* this visit only */ }
}

let newsId = 0;
const say = (kind, f) => set({ news: { id: (newsId += 1), kind, name: f.name, colour: colourHex(f.colour), at: f.at ?? null, emote: f.emote?.kind ?? null } });
const changed = (friends) => set({
  friends: friends.map((f) => ({ id: f.id, name: f.name, colour: f.colour, level: f.level, here: f.seen })), version: get().version + 1,
});

/** The page draws nothing while it is hidden, so a timer keeps the world going between friends. */
function keepGoing(p) {
  const seen = () => p.away(document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', seen);
  const timer = setInterval(() => {
    if (play !== p) { clearInterval(timer); document.removeEventListener('visibilitychange', seen); return; }
    if (document.visibilityState === 'hidden') p.tick();
    if (get().role === 'host') footing();
  }, 250);
}

/* ---------- the host ---------- */

/** Open this world to friends. */
export async function openWorld() {
  if (get().role !== 'solo' || get().status === 'opening') return;
  set({ status: 'opening', problem: null });
  try {
    room = await openRoom();
  } catch (err) {
    set({ status: 'idle', problem: err.kind ?? 'offline' });
    return;
  }
  play = createPlay({ host: true, card: get().card, changed, said: say });
  set({ role: 'host', status: 'open', code: room.code, link: inviteLink(room.code) });
  keepGoing(play);
  window.addEventListener('pagehide', closeWorld);
  answerDoor(room);
}

async function answerDoor(r) {
  let quietSince = Date.now();
  let renewed = Date.now();
  while (room === r) {
    if (Date.now() - renewed > RENEW_MS) {
      renewed = Date.now();
      renewRoom(r).catch(() => {}); // the poll below says what is wrong, if anything is
    }
    // A full world asks nobody, and says so to whoever knocks by never answering; a place that frees starts it again.
    if (play.friends.length < MAX_PLAYERS - 1) {
      try {
        const knocks = await pollRoom(r);
        if (room !== r) return;
        if (knocks.length) quietSince = Date.now();
        for (const k of knocks) doors.set(k.id, k);
        for (const id of [...doors.keys()]) if (!doors.get(id).taken && !knocks.some((k) => k.id === id)) doors.delete(id);
        showDoor();
        if (get().problem === 'offline') set({ problem: null });
      } catch (err) {
        if (err.kind === 'gone') { await reopen(r); return; }
        set({ problem: 'offline' }); // those already in play on; asked again below
      }
    }
    await sleep(Date.now() - quietSince > 600_000 ? POLL_IDLE_MS : POLL_MS);
  }
}

const showDoor = () => {
  const requests = [...doors.values()].filter((k) => !k.taken).map((k) => ({ id: k.id, name: cleanName([k.name.first, k.name.second]), colour: COLOURS[k.name.colour] ? k.name.colour : 0 }));
  if (requests.length > get().requests.length) say('knock', requests[requests.length - 1]);
  if (requests.length || get().requests.length) set({ requests });
};

/** The room ran out while the host slept: a new code for the same world. */
async function reopen(r) {
  try {
    const next = await openRoom();
    if (room !== r) { closeRoom(next); return; }
    room = next;
    doors.clear();
    set({ code: next.code, link: inviteLink(next.code), requests: [] });
    answerDoor(next);
  } catch { set({ problem: 'offline' }); setTimeout(() => { if (room === r) reopen(r); }, 10_000); }
}

/** Where a friend arrives: where the host last stood on ground, so nobody arrives in the air under a glider. */
let stood = null;
function footing() {
  const st = useGameStore.getState();
  if (!stood || (deeds.grounded && st.isAlive !== false)) stood = savePosition(st);
  return stood;
}

export async function letIn(id) {
  const k = doors.get(id);
  if (!k || !room || play.friends.length >= MAX_PLAYERS - 1) return;
  k.taken = true;
  showDoor();
  const p = play;
  const name = cleanName([k.name.first, k.name.second]);
  let link = null;
  try {
    const made = await answerLink(await iceServers(room.code), k.offer);
    link = made.link;
    await answerKnock(room, k, made.answer);
    await within(link.open, LINK_MS, 'link');
    const hello = await within(new Promise((done) => { link.onMessage = (m) => { link.onMessage = null; done(m); }; }), 10_000, 'link');
    if (play !== p) { link.close(); return; }
    if (hello.v !== SPEAKS) { link.send({ t: 'no', why: 'version' }); setTimeout(link.close, 500); return; }
    if (p.friends.length >= MAX_PLAYERS - 1) { link.send({ t: 'no', why: 'full' }); setTimeout(link.close, 500); return; }
    p.let(link, { name, colour: k.name.colour }, (w) => {
      const st = useGameStore.getState();
      link.send({ t: 'welcome', v: SPEAKS, ...w, world: worldPart(buildSaveData(st, { position: savePosition(st) })), at: footing(), slot: st._sessionWorldId, level: st.level });
    });
  } catch (err) {
    link?.close();
    if (play === p) say('missed', { name, colour: k.name.colour });
    console.warn('coop: a friend could not be let in', err);
  } finally { doors.delete(id); }
}

export function turnAway(id) {
  const k = doors.get(id);
  if (!k) return;
  k.taken = true;
  showDoor();
  answerKnock(room, k, null).catch(() => {}).finally(() => doors.delete(id));
}

/** Ask a friend who is in the world to leave it. */
export function removeFriend(id) {
  const link = play?.link(id);
  if (!link || get().role !== 'host') return;
  link.send({ t: 'bye', r: 'removed' });
  setTimeout(link.close, 200);
}

export function closeWorld() {
  if (get().role !== 'host') return;
  window.removeEventListener('pagehide', closeWorld);
  closeRoom(room);
  room = null;
  doors.clear();
  play.stop('closed');
  play = null;
  set({ role: 'solo', status: 'idle', problem: null, code: null, link: null, requests: [] });
}

/* ---------- the friend ---------- */

let attempt = 0;

/**
 * Knock at the world `code` names, wait to be let in, and take what its host sends.
 * @returns {Promise<{ world: object, at: object, slot: ?string, host: object, level: number }|null>} null when it did not
 *   happen; `useCoop` says why
 */
export async function joinWorld(code) {
  const mine = (attempt += 1);
  const still = () => mine === attempt;
  const fail = (problem) => { if (still()) set({ status: 'idle', problem }); return null; };
  code = normalizeCode(code);
  if (!code) return fail('gone');
  set({ status: 'asking', problem: null, code });
  const { name, colour } = get().card;
  let made = null;
  try {
    const ice = await iceServers(code);
    let answer = null;
    // A knock can be lost to another friend's at the same moment, so one that is gone is made once more.
    for (let tries = 0; tries < 2 && !answer; tries++) {
      made?.link.close();
      made = await offerLink(ice);
      const ticket = await knock(code, { name: { first: name[0], second: name[1], colour }, offer: made.offer });
      for (const until = Date.now() + WAIT_MS; Date.now() < until;) {
        await sleep(2000);
        if (!still()) { made.link.close(); return null; }
        const said = await waitAnswer(ticket);
        if (said.state === 'refused') { made.link.close(); return fail('refused'); }
        if (said.state === 'answer') { answer = said.sdp; break; }
        if (said.state === 'gone') break;
      }
    }
    if (!answer) { made.link.close(); return fail('gone'); }
    set({ status: 'linking' });
    await made.accept(answer);
    await within(made.link.open, LINK_MS, 'link');
    const { link } = made;
    const reply = within(new Promise((done, lost) => {
      link.onMessage = (m) => { if (m.t === 'welcome' || m.t === 'no') { link.onMessage = null; done(m); } }; // the rest waits in the link
      link.onClose = () => lost(Object.assign(new Error('link'), { kind: 'link' })); // the host gave up
    }), 120_000, 'link'); // a big world over a slow line
    link.send({ t: 'hello', v: SPEAKS });
    const w = await reply;
    if (!still()) { link.close(); return null; }
    const world = w.t === 'welcome' && w.v === SPEAKS ? readWorldPart(w.world, SHARED_STATE) : null;
    const at = w.at;
    if (!world || !Number.isInteger(w.id) || ![at?.x, at?.y, at?.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)) {
      link.close();
      return fail(w.t === 'no' ? (w.why === 'full' ? 'full' : 'version') : 'version');
    }
    if (COLOURS[w.colour]) set({ card: { name, colour: w.colour } });
    set({ status: 'loading', role: 'guest' });
    const enter = () => {
      play = createPlay({ host: false, card: get().card, changed, said: say, ended: end });
      play.enter(link, w);
      link.onClose = () => end('lost');
      keepGoing(play);
      window.addEventListener('pagehide', leaveWorld);
    };
    const host = (Array.isArray(w.players) ? w.players : []).find((p) => p?.id === 0) ?? {};
    return { world, at: { x: at.x, y: at.y, z: at.z }, slot: typeof w.slot === 'string' ? w.slot : null, host: { name: cleanName(host.name), colour: host.colour }, enter, leave: link.close };
  } catch (err) {
    made?.link.close();
    console.warn('coop: could not join', err);
    return fail(err.kind ?? 'link');
  }
}

/** The world came and could not be opened here. */
export const failJoin = (problem) => set({ status: 'idle', role: 'solo', problem });

/** Stop knocking. */
export function giveUp() {
  attempt += 1;
  set({ status: 'idle', problem: null });
}

/** The friend's world is built and they have pressed Start: the others see them from now. */
export function arrive() {
  if (get().role !== 'guest' || get().status !== 'loading') return;
  play.here();
  set({ status: 'playing' });
}

// The visit is over but the page still stands in the host's world, so the player is told, and goes home by a load.
function end(why) {
  if (!play || get().role !== 'guest') return;
  window.removeEventListener('pagehide', leaveWorld);
  play.stop('left');
  play = null;
  const s = useGameStore.getState();
  s.saveActiveWorld(savePosition(s));
  // The world on the page is nobody's now: it stops, the pointer is given back, and every save still goes home.
  setNetRole('solo');
  useGameStore.setState({ visitOver: true });
  set({ status: 'ended', problem: why });
}

export function leaveWorld() {
  if (get().role === 'guest') end('left');
}

/** Back to the player's own world. */
export function goHome() {
  leaveWorld();
  location.assign(location.pathname);
}

/* ---------- both ---------- */

let emotedAt = 0;
export function emote(kind) {
  const now = performance.now();
  if (!play || !Object.hasOwn(EMOTES, kind) || now - emotedAt < 700) return;
  emotedAt = now;
  play.emote(kind);
  say('self', { ...get().card, emote: { kind } });
}
/** Point out a place, [x, y, z]. */
export function ping(at) {
  if (!play) return;
  play.ping(at);
  say('ping', { ...get().card, at });
}
