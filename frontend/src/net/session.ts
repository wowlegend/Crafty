// session.js — opening a world to friends and joining one, from the first press to the last goodbye: the one place the
// interface reads (`useCoop`) and calls. The introductions go through net/signal.js, the links are net/link.js, and what
// happens once they are up is net/play.js.
import { create } from 'zustand';
import { useGameStore } from '../store/useGameStore.jsx';
import { buildSaveData, savePosition } from '../game/saveSchema.js';
import { deeds } from '../game/playerDeeds.js';
import type { Point, Triple } from '../types/place.ts';
import { openRoom, renewRoom, pollRoom, answerKnock, closeRoom, knock, waitAnswer, lendRelay, STRAIGHT, inviteLink, normalizeCode, SignalError } from './signal.ts';
import type { Knock, Room, Ticket } from './signal.ts';
import { offerLink, answerLink } from './link.ts';
import type { Link } from './link.ts';
import { keepBeforeVisit, keptBeforeVisit } from './beforeVisit.ts';
import { worldPart, readWorldPart } from './guestSave.ts';
import type { WorldPart } from './guestSave.ts';
import { SHARED_STATE } from './shared.ts';
import { cleanName, colourHex, randomName, COLOURS } from './names.ts';
import { isInt, isObject, isPlace } from './messages.ts';
import type { Card, Heard, PlayerId } from './messages.ts';
import { EMOTES } from './ui/emotes.js';
import { createPlay, MAX_PLAYERS } from './play.ts';
import type { Friend, Play, Said } from './play.ts';
import { setNetRole } from './role.ts';
import type { Role } from './role.ts';
import { registerTestHook } from '../devtest/testBridge.js';

/** What both browsers must speak: a build that changes a message's meaning adds one, and the two are told to reload. */
export const SPEAKS = 3;
const POLL_MS = 2500;
const POLL_IDLE_MS = 8000; // after ten minutes with nobody at the door
const RENEW_MS = 4 * 60_000; // the service forgets a room ten minutes after it was last renewed
const LINK_MS = 20000;
const AGAIN_MS = 60_000; // how long a friend let in may take to come back by the relay
const WAIT_MS = 5 * 60_000;
const CARD_KEY = 'crafty.friendCard';

const sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const within = <T>(promise: Promise<T>, ms: number, why: string): Promise<T> => Promise.race([promise, sleep(ms).then(() => { throw new Error(why); })]);
const whyOf = (err: unknown) => (err instanceof SignalError ? err.kind : null);

function readCard(): Card {
  try {
    const c = JSON.parse(localStorage.getItem(CARD_KEY) || 'null');
    if (c) return { name: cleanName(c.name), colour: isInt(c.colour) && COLOURS[c.colour] ? c.colour : 0 };
  } catch { /* unreadable: a new one */ }
  return { name: randomName(), colour: Math.floor(Math.random() * COLOURS.length) };
}

/** Why the last thing failed or ended; 'link': the two networks would not connect; 'relay': and today's relay is all lent. */
export type Problem = 'offline' | 'relay' | 'busy' | 'gone' | 'refused' | 'link' | 'version' | 'full' | 'lost' | 'closed' | 'removed' | 'left';
type NewsKind = 'join' | 'left' | 'emote' | 'ping' | 'knock' | 'missed' | 'self';

/** What the screens show. */
export interface Coop {
  role: Role;
  /** 'open': a host's world is open. 'asking': at a friend's door. */
  status: 'idle' | 'opening' | 'open' | 'asking' | 'linking' | 'loading' | 'playing' | 'ended';
  problem: Problem | null;
  code: string | null;
  link: string | null;
  /** This player's own. */
  card: Card;
  /** Who is at the door. */
  requests: ({ id: string } & Card)[];
  friends: ({ id: PlayerId; level: number; here: boolean } & Card)[];
  /** Grows whenever that list changes. */
  version: number;
  news: { id: number; kind: NewsKind; name: Card['name']; colour: string; at: Triple | null; emote: string | null } | null;
}
export const useCoop = create<Coop>(() => ({
  role: 'solo', status: 'idle', problem: null, code: null, link: null, card: readCard(), requests: [], friends: [], version: 0, news: null,
}));
const set = (p: Partial<Coop>) => useCoop.setState(p);
const get = () => useCoop.getState();

let play: Play | null = null;
let room: Room | null = null;
const doors = new Map<string, Knock & { taken?: boolean }>(); // knock id -> the knock, for the host
let visited = false; // a friend has come in since this world was opened

/** The running session, for the frame loop (net/ui/FriendsLayer.jsx). */
export const currentPlay = () => play;

// DEV-only: the friends' records and the link's delay, for tests/e2e/coop.spec.js.
if (import.meta.env.DEV) {
  registerTestHook('readWire', (id: number) => play?.link(id)?.wire?.());
  registerTestHook('readFriends', () => (play?.friends ?? []).map((f) => ({
    id: f.id, seen: f.seen, x: f.x, y: f.y, z: f.z, yaw: f.yaw, alive: f.alive, away: f.away, swings: f.swings, emote: f.emote?.kind ?? null, rtt: play?.link(f.id)?.rtt ?? null,
  })));
}

/** Choose this player's name and colour. */
export function setCard({ name, colour }: Partial<Card>) {
  const card = { name: cleanName(name ?? get().card.name), colour: colour !== undefined && COLOURS[colour] ? colour : get().card.colour };
  set({ card });
  try { localStorage.setItem(CARD_KEY, JSON.stringify(card)); } catch { /* this visit only */ }
}

let newsId = 0;
const say = (kind: NewsKind, f: Said) => set({ news: { id: (newsId += 1), kind, name: f.name, colour: colourHex(f.colour), at: f.at ?? null, emote: f.emote?.kind ?? null } });
const changed = (friends: Friend[]) => set({
  friends: friends.map((f) => ({ id: f.id, name: f.name, colour: f.colour, level: f.level, here: f.seen })), version: get().version + 1,
});

/** The page draws nothing while it is hidden, so a timer keeps the world going between friends. */
function keepGoing(p: Play) {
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
    set({ status: 'idle', problem: whyOf(err) ?? 'offline' });
    return;
  }
  play = createPlay({ host: true, card: get().card, changed, said: say });
  set({ role: 'host', status: 'open', code: room.code, link: inviteLink(room.code) });
  keepGoing(play);
  window.addEventListener('pagehide', closeWorld);
  answerDoor(room);
}

async function answerDoor(r: Room) {
  let quietSince = Date.now();
  let renewed = Date.now();
  while (room === r) {
    if (Date.now() - renewed > RENEW_MS) {
      renewed = Date.now();
      renewRoom(r).catch(() => {}); // the poll below says what is wrong, if anything is
    }
    // A full world asks nobody, and says so to whoever knocks by never answering; a place that frees starts it again.
    if (play && play.friends.length < MAX_PLAYERS - 1) {
      try {
        const knocks = await pollRoom(r);
        if (room !== r) return;
        if (knocks.length) quietSince = Date.now();
        for (const k of knocks) {
          if (doors.has(k.id)) continue;
          doors.set(k.id, k);
          // Let in once, and the two could not connect: they come back by the relay, and the host is not asked again.
          if (k.again && !cameBack.has(k.again) && letInAt.get(k.again)! > Date.now() - AGAIN_MS - LINK_MS) { cameBack.add(k.again); letIn(k.id); }
        }
        for (const [id, d] of [...doors]) if (!d.taken && !knocks.some((k) => k.id === id)) doors.delete(id);
        showDoor();
        if (get().problem === 'offline') set({ problem: null });
      } catch (err) {
        if (whyOf(err) === 'gone') { await reopen(r); return; }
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
async function reopen(r: Room) {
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
let stood: Point | null = null;
function footing() {
  const st = useGameStore.getState();
  if (!stood || (deeds.grounded && st.isAlive !== false)) stood = savePosition(st);
  return stood;
}

/** Knocks let in, and when; those of them who came back to try by the relay. */
const letInAt = new Map<string, number>();
const cameBack = new Set<string>();

export async function letIn(id: string) {
  const k = doors.get(id);
  const p = play;
  if (!k || !room || !p || p.friends.length >= MAX_PLAYERS - 1) return;
  k.taken = true;
  letInAt.set(id, Date.now());
  showDoor();
  const name = cleanName([k.name.first, k.name.second]);
  let link: Link | null = null;
  try {
    const relay = k.again ? (await lendRelay(room.code, k.again)).servers : null;
    const made = await answerLink(relay ?? STRAIGHT, k.offer);
    const to = link = made.link;
    await answerKnock(room, k, made.answer);
    await within(to.open, LINK_MS, 'link');
    letInAt.delete(id); // they are linked: this knock brings nobody back
    const hello = await within(new Promise<{ t: string } & Heard<'hello'>>((done) => { to.onMessage = (m) => { to.onMessage = null; done(m); }; }), 10_000, 'link');
    if (play !== p) { to.close(); return; }
    if (hello.v !== SPEAKS) { to.send({ t: 'no', why: 'version' }); setTimeout(to.close, 500); return; }
    if (p.friends.length >= MAX_PLAYERS - 1) { to.send({ t: 'no', why: 'full' }); setTimeout(to.close, 500); return; }
    const first = !p.friends.length;
    p.let(to, { name, colour: k.name.colour }, (w) => {
      const st = useGameStore.getState();
      const save = buildSaveData(st, { position: savePosition(st) });
      if (first && st._sessionWorldId) keepBeforeVisit(st._sessionWorldId, save);
      visited = true;
      to.send({ t: 'welcome', v: SPEAKS, ...w, world: worldPart(save), at: footing(), slot: st._sessionWorldId, level: st.level });
    });
  } catch (err) {
    link?.close();
    // Not news while they may still come back by the relay.
    setTimeout(() => { if (play === p && !cameBack.has(id)) say('missed', { name, colour: k.name.colour }); }, k.again ? 0 : 25_000);
    console.warn('coop: a friend could not be let in', err);
  } finally { doors.delete(id); }
}

export function turnAway(id: string) {
  const k = doors.get(id);
  if (!k || !room) return;
  k.taken = true;
  showDoor();
  answerKnock(room, k, null).catch(() => {}).finally(() => doors.delete(id));
}

/** Ask a friend who is in the world to leave it. */
export function removeFriend(id: PlayerId) {
  const link = play?.link(id);
  if (!link || get().role !== 'host') return;
  link.send({ t: 'bye', r: 'removed' });
  setTimeout(link.close, 200);
}

export function closeWorld() {
  if (get().role !== 'host') return;
  window.removeEventListener('pagehide', closeWorld);
  if (room) closeRoom(room);
  room = null;
  doors.clear();
  play?.stop('closed');
  play = null;
  set({ role: 'solo', status: 'idle', problem: null, code: null, link: null, requests: [] });
  const { _sessionWorldId, addNotification } = useGameStore.getState();
  if (visited && _sessionWorldId && keptBeforeVisit()?.id === _sessionWorldId) addNotification?.('coop.putBack', 'info');
  visited = false;
}

/* ---------- the friend ---------- */

let attempt = 0;

/** A friend's world, sent and checked, and not entered yet. */
export interface Visit {
  world: WorldPart;
  /** Where to stand in it. */
  at: Point;
  /** The host's own save of it, to know the host's other tab by. */
  slot: string | null;
  host: Card;
  /** Go in, once the page has loaded the world. */
  enter(): void;
  leave(): void;
}

/** Knock at the world `asked` names, wait to be let in, and take what its host sends. Null when it did not happen; `useCoop` says why. */
export async function joinWorld(asked: string): Promise<Visit | null> {
  const mine = (attempt += 1);
  const still = () => mine === attempt;
  const fail = (problem: Problem) => { if (still()) set({ status: 'idle', problem }); return null; };
  const code = normalizeCode(asked);
  if (!code) return fail('gone');
  set({ status: 'asking', problem: null, code });
  const { name, colour } = get().card;
  let made: Awaited<ReturnType<typeof offerLink>> | null = null;
  try {
    let ice = STRAIGHT;
    let again: string | null = null;
    for (;;) {
      let answer: string | null = null;
      let ticket: Ticket | null = null;
      // A knock can be lost to another friend's at the same moment, so one that is gone is made once more.
      for (let tries = 0; tries < 2 && !answer; tries++) {
        made?.link.close();
        made = await offerLink(ice);
        ticket = await knock(code, { name: { first: name[0], second: name[1], colour }, offer: made.offer, again });
        for (const until = Date.now() + WAIT_MS; Date.now() < until;) {
          await sleep(2000);
          if (!still()) { made.link.close(); return null; }
          const said = await waitAnswer(ticket);
          if (said.state === 'refused') { made.link.close(); return fail('refused'); }
          if (said.state === 'answer') { answer = said.sdp; break; }
          if (said.state === 'gone') break;
        }
      }
      if (!answer || !made || !ticket) { made?.link.close(); return fail('gone'); }
      set({ status: 'linking' });
      await made.accept(answer);
      if (await within(made.link.open.then(() => true), LINK_MS, 'link').catch(() => false)) break;
      // The two networks let no straight link through: once more by the relay, if it is to be had.
      made.link.close();
      if (!still()) return null;
      if (again) return fail('link');
      const { servers, spent } = await lendRelay(code, ticket.id);
      if (!servers) return fail(spent ? 'relay' : 'link');
      ice = servers;
      again = ticket.id;
    }
    const { link } = made;
    const reply = within(new Promise<{ t: string } & Heard<'welcome'> & Heard<'no'>>((done, lost) => {
      link.onMessage = (m) => { if (m.t === 'welcome' || m.t === 'no') { link.onMessage = null; done(m); } }; // the rest waits in the link
      link.onClose = () => lost(Object.assign(new Error('link'), { kind: 'link' })); // the host gave up
    }), 120_000, 'link'); // a big world over a slow line
    link.send({ t: 'hello', v: SPEAKS });
    const w = await reply;
    if (!still()) { link.close(); return null; }
    const world = w.t === 'welcome' && w.v === SPEAKS ? readWorldPart(w.world, SHARED_STATE) : null;
    const { id, players, state } = w;
    const { x, y, z } = isObject(w.at) ? w.at : {};
    const at = [x, y, z];
    if (!world || !isInt(id) || !isPlace(at)) {
      link.close();
      return fail(w.t === 'no' ? (w.why === 'full' ? 'full' : 'version') : 'version');
    }
    if (isInt(w.colour) && COLOURS[w.colour]) set({ card: { name, colour: w.colour } });
    set({ status: 'loading', role: 'guest' });
    const enter = () => {
      const p = play = createPlay({ host: false, card: get().card, changed, said: say, ended: end });
      p.enter(link, { id, players, state });
      link.onClose = () => end('lost');
      keepGoing(p);
      window.addEventListener('pagehide', leaveWorld);
    };
    const host = (Array.isArray(players) ? players : []).find((p) => p?.id === 0) ?? {};
    return { world, at: { x: at[0], y: at[1], z: at[2] }, slot: typeof w.slot === 'string' ? w.slot : null, host: { name: cleanName(host.name), colour: isInt(host.colour) ? host.colour : 0 }, enter, leave: link.close };
  } catch (err) {
    made?.link.close();
    console.warn('coop: could not join', err);
    return fail(whyOf(err) ?? 'link');
  }
}

/** The world came and could not be opened here. */
export const failJoin = (problem: Problem) => set({ status: 'idle', role: 'solo', problem });

/** Stop knocking. */
export function giveUp() {
  attempt += 1;
  set({ status: 'idle', problem: null });
}

/** The friend's world is built and they have pressed Start: the others see them from now. */
export function arrive() {
  if (get().role !== 'guest' || get().status !== 'loading') return;
  play?.here();
  set({ status: 'playing' });
}

// The visit is over but the page still stands in the host's world, so the player is told, and goes home by a load.
function end(why: Problem) {
  if (!play || get().role !== 'guest') return;
  window.removeEventListener('pagehide', leaveWorld);
  play.stop(why);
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
export function emote(kind: string) {
  const now = performance.now();
  if (!play || !Object.hasOwn(EMOTES, kind) || now - emotedAt < 700) return;
  emotedAt = now;
  play.emote(kind);
  say('self', { ...get().card, emote: { kind } });
}
/** Point out a place, [x, y, z]. */
export function ping(at: Triple) {
  if (!play) return;
  play.ping(at);
  say('ping', { ...get().card, at });
}
