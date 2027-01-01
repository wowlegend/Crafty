// session.js — opening a world to friends and joining one, from the first press to the last goodbye: the one place the
// interface reads (`useCoop`) and calls. The introductions go through net/signal.js, the links are net/link.js, and what
// happens once they are up is net/play.js.
import { create } from 'zustand';
import { useGameStore } from '../store/useGameStore.jsx';
import { buildSaveData, savePosition } from '../game/saveSchema.js';
import { story } from '../game/road.ts';
import { deeds } from '../game/playerDeeds.js';
import { tickWorldClock } from '../game/worldClock.js';
import { passUnseen } from '../game/mobHazards.ts';
import type { Point, SavedSpot, Triple } from '../types/place.ts';
import { openRoom, renewRoom, pollRoom, answerKnock, closeRoom, knock, leaveDoor, waitAnswer, STRAIGHT, inviteLink, normalizeCode, reaches, SignalError } from './signal.ts';
import type { Knock, Room, Ticket } from './signal.ts';
import { offerLink, answerLink } from './link.ts';
import type { Link } from './link.ts';
import type { GameState } from '../store/gameState.ts';
import { openWorldOf, toVillage } from './invited.ts';
import { copiesOf, forgetVillage, inVillage, isVillage } from './village.ts';
import { count } from '../utils/counts.ts';
import { openLink, openToAll, rememberWorld } from './openLink.ts';
import { buildsIn, openWho } from './openSelf.ts';
import { relayLink } from './relay.ts';
import { keepBeforeVisit, keptBeforeVisit } from './beforeVisit.ts';
import { answerForNote, heldElsewhere } from './copiedTab.ts';
import { dropDoor, dropWait, keepDoor, keepWait, takeDoor, type Left } from './leftOpen.ts';
import { readWorldPart, SLOT_MOST, worldPart } from './guestSave.ts';
import type { WorldPart } from './guestSave.ts';
import { SHARED_STATE } from './shared.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import type { Line } from '../i18n/i18n.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { BASE_CAPSULE } from '../game/beasts.ts';
import { besidePlayer } from '../game/beside.ts';
import { CARD_KEY, readCard } from './card.ts';
import { cleanName, colourHex, COLOURS } from './names.ts';
import { isInt, isObject, isPlace, SPEAKS } from './messages.ts';
import type { Card, Heard, Message, PlayerId } from './messages.ts';
import { gameMark } from './sameGame.ts';
import { EMOTES } from './ui/emotes.js';
import { createPlay, listsTold, MAX_PLAYERS } from './play.ts';
import type { Friend, Play, Said } from './play.ts';
import { company } from './company.ts';
import { HANDS_OFF_MS, untouchedFor, watchHands } from './handsOff.ts';
import { heartbeat, whileAway } from './heartbeat.ts';
import { inSession, leadsWorld, net, setNetRole } from './role.ts';
import { GameMethods } from '../GameMethods';
import type { Role } from './role.ts';
import { registerTestHook } from '../devtest/testBridge.js';

const ourGame = () => gameMark(listsTold());
const POLL_MS = 2500;
const POLL_IDLE_MS = 8000; // after ten minutes with nobody at the door
const RENEW_MS = 4 * 60_000; // the service shuts a room ten minutes after it was last renewed
const LINK_MS = 20000;
/** An answer older than this finds the host's straight end gone, or about to be; one older than the next, the host gone from the relay
 *  too (LINK_MS after the answer, and net/relay.ts MEET_MS). */
const FRESH_MS = 15_000, STANDS_MS = 45_000;
const RELAY_MS = 40_000; // the two come to the relay up to half a minute apart (net/relay.ts)
const WAIT_MS = 5 * 60_000;
const WAIT_POLL_MS = 2000;
/** A line that held this long and breaks is worth going after. */
const HELD_MS = 10_000;
/** How long a friend waits for a host whose page went, which is mostly only loading again; and for how long that host lets them in unasked. */
const BACK_MS = 60_000, EXPECTS_MS = 3 * 60_000;
/** Checks at the door that may fail in a row: a phone in a lift, or a class behind one address asking too often. */
const MISSES = 6;
const TOLD = 'crafty.openTold';
const WHO_KEY = 'crafty.friendWho';

const sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const whyOf = (err: unknown) => (err instanceof SignalError ? err.kind : null);

/** This browser's own mark, which it tells nobody. In the open worlds it goes by another, which only their server is told (openSelf.ts): with it
 *  anybody would be this player there, and could take down what they built. */
function ownMark(): string {
  try {
    const kept = localStorage.getItem(WHO_KEY);
    if (kept && kept.length === 16 && /^[\w-]+$/.test(kept)) return kept;
  } catch { /* unreadable: a new one */ }
  const who = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(WHO_KEY, who); } catch { /* this visit only */ }
  return who;
}

/** This browser at the door `code`, so that a host can turn it away for good (rooms.js knock), and let it in again unasked: that host is told it. At
 *  another door it is another, or whoever had a friend in once could walk in as them wherever they are. */
async function readWho(code: string): Promise<string> {
  const mark = ownMark();
  if (!crypto.subtle) return mark; // a page that did not come over https: somebody's own machine
  const by = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${mark} ${code}`)));
  return btoa(String.fromCharCode(...by.subarray(0, 12))).replaceAll('+', '-').replaceAll('/', '_');
}

/** Why the last thing failed or ended; 'link': the two networks would not connect; 'relay': and today's relay is used up;
 *  'noanswer': nobody came to the door; 'back': the host's page went, and may be here again in a moment; 'noline': this browser's own line is down, and it waits for it;
 *  'elsewhere': they came in again in another tab; 'ended': this player ended their village. */
export type Problem = 'offline' | 'relay' | 'busy' | 'gone' | 'refused' | 'noanswer' | 'link' | 'version' | 'full' | 'lost' | 'closed' | 'removed' | 'spent' | 'used' | 'idle' | 'left' | 'back' | 'noline' | 'elsewhere' | 'away' | 'ended';
export type NewsKind = 'join' | 'left' | 'page' | 'lost' | 'spent' | 'emote' | 'ping' | 'knock' | 'missed' | 'wentAway' | 'noRoom' | 'shut' | 'version' | 'self';

/** What the screens show. */
export interface Coop {
  role: Role;
  /** 'open': a host's world is open. 'asking': at a friend's door. */
  status: 'idle' | 'opening' | 'open' | 'asking' | 'linking' | 'loading' | 'playing' | 'ended';
  problem: Problem | null;
  /** At the door of a host whose page went, till it is here again. */
  waits: boolean;
  code: string | null;
  link: string | null;
  /** This player's own. */
  card: Card;
  /** The world is open to strangers and leads itself (src/open/). */
  open: boolean;
  /** Who is at the door; `refused`: turned away once already, so the next no is for good. */
  requests: ({ id: string; refused: boolean } & Card)[];
  friends: ({ id: PlayerId; level: number; here: boolean; /** A program plays them. */ agent: boolean } & Card)[];
  /** In a world open to strangers: whom this player does not want to see. */
  hidden: ReadonlySet<PlayerId>;
  /** There, some of what others built is not shown to this player, who asked for that. */
  lessBuilt: boolean;
  /** They started this village: they may put somebody out, change its link, and go back to a copy of it, of which these are the hours and how many blocks stood. */
  started: { copies: [at: number, blocks: number][] } | null;
  /** Whose line is broken, and being mended. */
  mending: readonly PlayerId[];
  /** Grows whenever that list changes. */
  version: number;
  news: { id: number; kind: NewsKind; name: Card['name']; agent?: boolean; colour: string; at: Triple | null; emote: string | null } | null;
}
export const useCoop = create<Coop>(() => ({
  role: 'solo', status: 'idle', problem: null, waits: false, code: null, link: null, card: readCard(), open: false, requests: [], friends: [], hidden: new Set<PlayerId>(), lessBuilt: false, started: null, mending: [], version: 0, news: null,
}));
const set = (p: Partial<Coop>) => useCoop.setState(p);
const get = () => useCoop.getState();

let play: Play | null = null;
let room: Room | null = null;
/** A knock as the host has it; `taken`: answered, or being answered, so its card is down. */
type Caller = Knock & { taken?: boolean };
const doors = new Map<string, Caller>(); // by knock id
/** How often each browser was turned away under this code: the second time is for good, and so is being asked to leave. A knock
 *  told no is here too, for good, in case the word does not reach the service. A new code is a new door, open to whoever it is
 *  given to. */
const refusals = new Map<string, number>();
const FOR_GOOD = 2;
const shutOut = (k: Caller) => [k.id, k.who].some((mark) => !!mark && (refusals.get(mark) ?? 0) >= FOR_GOOD);
/** The browser each friend who is in came from. */
const inside = new Map<PlayerId, string>();
/** The browsers of the friends who were in when this page or theirs went or their line broke, and until when they come in again unasked. */
const expected = new Map<string, number>();
const isExpected = (who?: string) => !!who && (expected.get(who) ?? 0) > Date.now();
/** What is left here of this caller, whose page went away without a word and is back: they take their own place again. */
const ghosts = (p: Play, k: Caller) => p.friends.filter((f) => !!k.who && inside.get(f.id) === k.who);
const full = (p: Play, k: Caller) => p.friends.length - ghosts(p, k).length >= MAX_PLAYERS - 1;
const cardOf = (k: Caller): Card => ({ name: cleanName([k.name.first, k.name.second]), colour: COLOURS[k.name.colour] ? k.name.colour : 0 });
let visited = false; // a friend has come in since this world was opened

/** The running session, for the frame loop (net/ui/FriendsLayer.jsx). */
export const currentPlay = () => play;

// DEV-only: the friends' records and the link's delay, for tests/e2e/coop.spec.js.
if (import.meta.env.DEV) {
  registerTestHook('readWire', (id: number) => play?.link(id)?.wire?.());
  registerTestHook('readFriends', () => (play?.friends ?? []).map((f) => ({
    id: f.id, seen: f.seen, x: f.x, y: f.y, z: f.z, yaw: f.yaw, alive: f.alive, grounded: f.grounded, away: f.away, swings: f.swings, emote: f.emote?.kind ?? null, guard: f.guard, body: f.beast, rtt: play?.link(f.id)?.rtt ?? null,
  })));
}

/** Choose this player's name and colour. */
export function setCard({ name, colour }: Partial<Card>) {
  const card = { name: cleanName(name ?? get().card.name), colour: colour !== undefined && COLOURS[colour] ? colour : get().card.colour };
  set({ card });
  try { localStorage.setItem(CARD_KEY, JSON.stringify(card)); } catch { /* this visit only */ }
}

let newsId = 0;
const say = (kind: NewsKind, f: Said) => (f.id !== undefined && get().hidden.has(f.id) ? undefined : set({ news: { id: (newsId += 1), kind, name: f.name, agent: f.agent, colour: colourHex(f.colour), at: f.at ?? null, emote: f.emote?.kind ?? null } }));
const changed = (friends: Friend[], hidden: ReadonlySet<PlayerId>) => set({
  hidden: new Set(hidden),
  friends: friends.map((f) => ({ id: f.id, name: f.name, colour: f.colour, level: f.level, here: f.seen, agent: f.agent })), version: get().version + 1,
});

/** The page draws nothing while it is hidden, so a beat of its own keeps the world and its clock going between friends. */
function keepGoing(p: Play) {
  let stop: (() => void) | null = null, beatAt = 0;
  const nobodyWatches = watchHands();
  /** Out of sight no frame is drawn, and the world goes on by this. */
  const beat = () => {
    const now = performance.now(), dt = (now - beatAt) / 1000;
    beatAt = now;
    if (play !== p) { stop?.(); stop = null; return; }
    if (inSession()) {
      tickWorldClock();
      passUnseen(dt * 1000); // a friend's page too: the ground holds only so many marks, and those of an hour would all strike at once when its player is back
      if (leadsWorld()) for (const f of whileAway) try { f(dt); } catch (err) { console.warn('coop: a step out of sight failed', err); }
    }
    p.tick();
  };
  const seen = () => {
    const hidden = document.visibilityState === 'hidden', { role, status, code, open } = get();
    p.away(hidden);
    if (hidden === !!stop) return;
    // A phone drops a page that is out of sight without a word to it: what it would have left is left now.
    if (role === 'guest' && status === 'playing' && code && !open) { if (hidden) keepWait(code, true, stoodAt(), cameBy); else dropWait(); }
    stop?.();
    beatAt = performance.now();
    stop = hidden ? heartbeat(beat) : null;
  };
  document.addEventListener('visibilitychange', seen);
  const timer = setInterval(() => {
    if (play !== p) { clearInterval(timer); stop?.(); stop = null; nobodyWatches(); document.removeEventListener('visibilitychange', seen); return; }
    if (get().open && untouchedFor() > HANDS_OFF_MS) { end('idle'); return; }
    seen();
    const mending = p.mending();
    if (String(mending) !== String(get().mending)) set({ mending });
    if (stop && performance.now() - beatAt > 400) beat(); // where the worker's beat does not come
    if (get().role === 'host') footing();
  }, 250);
}

/* ---------- the host ---------- */

/** Open this world to friends. */
export async function openWorld() {
  if (get().role !== 'solo' || get().status === 'opening') return;
  if (story.away) { set({ problem: 'away' }); return; } // a land they flew to is nobody's to join: their world is at home
  set({ status: 'opening', problem: null });
  let r: Room;
  try {
    r = await openRoom();
  } catch (err) {
    set({ status: 'idle', problem: whyOf(err) ?? 'offline' });
    return;
  }
  holdOpen(r);
}

let unanswer = () => {};
/** This world is open behind `r`. */
function holdOpen(r: Room) {
  room = r;
  ourGame(); // now, not while a friend is let in and the world runs
  play = createPlay({
    host: true, card: get().card, changed,
    said: say,
    went(f) { const who = inside.get(f.id); if (who) expected.set(who, Date.now() + EXPECTS_MS); }, // nobody is asked twice about a friend whose phone was in another app
  });
  set({ role: 'host', status: 'open', problem: null, code: r.code, link: inviteLink(r.code) });
  count('link');
  keepGoing(play);
  window.addEventListener('pagehide', pageGoes);
  unanswer = answerForNote(() => room?.code ?? null);
  answerDoor(r);
}

/** The door as it stands, for this tab's next page. Written while it is open too: a phone drops a page without a word. */
function noteDoor() {
  if (!room || !play) return;
  const were = new Set([...play.friends.map((f) => inside.get(f.id)), ...[...expected.keys()].filter(isExpected)].filter((who) => who !== undefined));
  keepDoor({ room, slot: useGameStore.getState()._sessionWorldId, inside: [...were], out: [...refusals].filter(([, n]) => n >= FOR_GOOD).map(([mark]) => mark) });
}

/** The page goes: closed, or only loading again. Its door stays for as long as the service keeps it, and the friends wait at it. */
function pageGoes() {
  if (get().role !== 'host') return;
  // The world was deleted or put back (ui/menu/WorldManager.tsx): there is none for them to wait at.
  if (useGameStore.getState()._slotDeleted) { closeWorld(); return; }
  noteDoor();
  putAway('back');
  window.addEventListener('pageshow', (e) => { if (e.persisted) comeBack(); }, { once: true });
}

/** This tab had its world open to friends when its page went: it is open again by the same code, and whoever was in comes in unasked. */
export async function comeBack() {
  const door = takeDoor();
  if (!door || get().role === 'host') return;
  const { room: r, slot, inside: were, out } = door, tell = (key: 'coop.openAgain' | 'coop.shutAgain') => useGameStore.getState().addNotification?.(key, 'info');
  const ours = get().role === 'solo' && get().status === 'idle';
  if (ours) set({ status: 'opening', problem: null });
  const elsewhere = await heldElsewhere(r.code);
  if (elsewhere || !ours || useGameStore.getState()._sessionWorldId !== slot) {
    if (!elsewhere) closeRoom(r); // the tab went on to another world, or to a friend's
    if (ours) set({ status: 'idle' });
    return;
  }
  try { await renewRoom(r); } catch (err) {
    if (whyOf(err) === 'gone') { set({ status: 'idle' }); tell('coop.shutAgain'); return; } // else the door's own rounds ask again
  }
  for (const who of were) expected.set(who, Date.now() + EXPECTS_MS);
  for (const mark of out) refusals.set(mark, FOR_GOOD);
  visited = were.length > 0;
  holdOpen(r);
  tell('coop.openAgain');
  if (were.length) useGameStore.getState().markGameStarted(); // they are on their way, and the world is not to stand still at its title
}

async function answerDoor(r: Room) {
  let quietSince = Date.now();
  let renewed = Date.now();
  while (room === r) {
    if (Date.now() - renewed > RENEW_MS) {
      renewed = Date.now();
      renewRoom(r).catch(() => {}); // the poll below says what is wrong, if anything is
    }
    try {
      const knocks = await pollRoom(r);
      if (room !== r || !play) return;
      if (knocks.length) quietSince = Date.now();
      for (const [id, d] of [...doors]) if (!d.taken && !knocks.some((k) => k.id === id)) doors.delete(id);
      for (const k of knocks) {
        const known = doors.get(k.id);
        if (known?.taken) continue;
        if (shutOut(k)) refuse(k);
        else if (full(play, k)) refuse(k, 'full');
        else if (!known) { doors.set(k.id, k); if (isExpected(k.who) || ghosts(play, k).length) letIn(k.id); }
      }
      noteDoor();
      showDoor();
      if (get().problem === 'offline') set({ problem: null });
    } catch (err) {
      if (room !== r) return; // closed, or under a new code, while the answer was on its way: opened again, the old code would be shut by nobody
      // Nobody renews the room of a page that stands still in another app: the code its host sent is theirs to open again.
      const why = whyOf(err) === 'gone' ? await renewRoom(r).then(() => null, whyOf) : 'offline';
      if (why === 'gone') { await newCode(r, true); return; }
      if (why && room === r) set({ problem: 'offline' }); // those already in play on; asked again below
    }
    await sleep(Date.now() - quietSince > 600_000 ? POLL_IDLE_MS : POLL_MS);
  }
}

const showDoor = () => {
  const requests = [...doors.values()].filter((k) => !k.taken).map((k) => ({ id: k.id, ...cardOf(k), refused: !!k.who && refusals.has(k.who) }));
  if (requests.length > get().requests.length) { const { name, colour } = requests[requests.length - 1]; say('knock', { name, colour }); }
  if (requests.length || get().requests.length) set({ requests });
};

/** A no at the door, with the card down at once. One lost on the way is made again when the next poll brings the knock back. */
function refuse(k: Caller, why?: 'full') {
  if (why && doors.has(k.id)) say('noRoom', cardOf(k)); // the host saw them there
  k.taken = true;
  doors.set(k.id, k);
  showDoor();
  if (room) answerKnock(room, k, null, why).catch(() => {}).finally(() => doors.delete(k.id));
}

/** A new code for the same world, when the host asks for one, or, `ranOut`, when they were away too long to have the old one back. The old
 *  code and its link open nothing any more, for whoever has them; the friends who are in stay. */
export async function newCode(r = room, ranOut = false) {
  if (!r || room !== r) return;
  try {
    const next = await openRoom();
    if (room !== r) { closeRoom(next); return; }
    room = next;
    // A friend being let in this moment hears of it through the old room, which else runs out by itself.
    if (![...doors.values()].some((k) => k.taken)) closeRoom(r);
    doors.clear();
    refusals.clear();
    set({ code: next.code, link: inviteLink(next.code), requests: [], problem: null });
    play?.moves(next.code);
    if (ranOut) useGameStore.getState().addNotification?.('coop.newCode.ranOut', 'warning');
    answerDoor(next);
  } catch { set({ problem: 'offline' }); setTimeout(() => newCode(r, ranOut), 10_000); }
}

/** Where a friend arrives: where the host last stood on ground, so nobody arrives in the air under a glider. */
let stood: Point | null = null;
function footing() {
  const st = useGameStore.getState();
  if (!stood || (deeds.grounded && st.isAlive !== false)) stood = savePosition(st);
  return stood;
}
/** And beside them, for they came in inside each other, and neither saw that the other was there (playtest, 1 Jan 2027): on the ship's own planks, or on the
 *  same floor with no wall between. */
const BESIDE_M = [1.7, 1.2], FEET_M = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;
function besideMe() {
  const at = footing(), { ship } = GameMethods, deck = ship?.bears(at) ? ship : null;
  const feet = { x: at.x, y: at.y - FEET_M, z: at.z }, floorAt = useGameStore.getState().getMobFloor;
  const beside = deck ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: at.x + Math.sin(i * 2.36) * BESIDE_M[0], y: at.y, z: at.z + Math.cos(i * 2.36) * BESIDE_M[0] })).find((p) => deck.bears(p) && Math.abs((deck.planksUnder(p) ?? NaN) - (deck.planksUnder(at) ?? NaN)) < 0.5)
    : floorAt && besidePlayer(floorAt, feet, Math.PI / 2, BESIDE_M);
  return beside ? { ...at, x: beside.x, y: deck ? at.y : beside.y + FEET_M, z: beside.z } : at;
}

/** Whether it opens in `ms`. */
const opened = (link: Link, ms: number) => Promise.race([
  link.open.then(() => true), sleep(ms).then(() => false), new Promise<boolean>((done) => { link.onClose = () => done(false); }),
]);

/** The relay's links that are not open yet: whoever gives up or shuts the door takes them along. */
const onTheWay = new Set<Link>();
function byRelay(code: string, id: string, side: 'host' | 'friend') {
  const link = relayLink(code, id, side);
  onTheWay.add(link);
  link.open.then(() => onTheWay.delete(link));
  setTimeout(() => onTheWay.delete(link), RELAY_MS);
  return link;
}
const turnBack = () => { for (const link of onTheWay) link.close(); onTheWay.clear(); };

/** The host's end of a link just made, with the friend's first word on it; null when it does not open. */
async function greeted(link: Link, ms: number): Promise<({ t: string } & Heard<'hello'>) | null> {
  const hello = new Promise<{ t: string } & Heard<'hello'>>((done) => { link.onMessage = (m) => { link.onMessage = null; done(m); }; });
  const said = await opened(link, ms) ? await Promise.race([hello, sleep(10_000).then(() => null)]) : null;
  if (!said) link.close();
  return said;
}

export async function letIn(id: string) {
  const k = doors.get(id);
  const r = room, p = play;
  if (!k || k.taken || !r || !p) return;
  if (full(p, k)) { refuse(k, 'full'); return; }
  if (k.who) refusals.delete(k.who); // welcome after all: a later no is a first one again
  k.taken = true;
  showDoor();
  const card = cardOf(k), ghost = ghosts(p, k)[0];
  let link: Link | null = null;
  try {
    const made = await answerLink(STRAIGHT, k.offer);
    link = made.link;
    await answerKnock(r, k, made.answer);
    let hello = await greeted(link, LINK_MS);
    // The two networks let no straight link through: both sides go to the relay, which knows this knock.
    if (!hello && play === p) hello = await greeted(link = byRelay(r.code, id, 'host'), RELAY_MS);
    const to = link;
    if (play !== p) { to.close(); return; }
    if (!hello) throw new Error('link');
    const no = hello.v !== SPEAKS || hello.g !== ourGame() ? 'version' : full(p, k) ? 'full' : null;
    if (no) {
      say(no === 'full' ? 'noRoom' : no, card);
      to.send({ t: 'no', why: no });
      setTimeout(to.close, 500);
      return;
    }
    // Who comes in twice is here once. The page they had may be standing there still, in another tab, and is told so: by a line that only ends it would
    // come back in and put this one out. Its own goodbye says that it has heard; one that is gone never answers.
    let dead = false;
    to.onClose = () => { dead = true; };
    for (const old of ghosts(p, k)) p.link(old.id)?.send({ t: 'bye', r: 'elsewhere' });
    for (let i = 0; i < 15 && !dead && play === p && ghosts(p, k).length; i++) await sleep(100);
    if (dead || play !== p) { to.close(); return; }
    for (const old of ghosts(p, k)) p.link(old.id)?.close();
    const first = !p.friends.length;
    const f = p.let(to, { name: card.name, colour: k.name.colour }, (w) => {
      GameMethods.ship?.mark();
      const st = useGameStore.getState();
      const save = buildSaveData(st, { position: savePosition(st) });
      if (first && st._sessionWorldId) keepBeforeVisit(st._sessionWorldId, save);
      visited = true;
      to.send({ t: 'welcome', v: SPEAKS, ...w, world: worldPart(save), at: besideMe(), aboard: !!GameMethods.ship?.bears(footing()), slot: st._sessionWorldId, level: st.level });
    });
    if (k.who) { inside.set(f.id, k.who); expected.delete(k.who); }
  } catch (err) {
    link?.close();
    // One who was in another app meanwhile has knocked again, or is in by now: nothing is wrong.
    const again = !!k.who && [...doors.values()].some((d) => d !== k && d.who === k.who);
    if (play === p && !again && ghosts(p, k)[0] === ghost) say(link?.spent ? 'spent' : link?.alone || whyOf(err) === 'gone' ? 'wentAway' : 'missed', card);
    console.warn('coop: a friend could not be let in', err);
  } finally { doors.delete(id); }
}

export function turnAway(id: string) {
  const k = doors.get(id);
  if (!k || k.taken) return;
  refusals.set(id, FOR_GOOD);
  if (k.who) refusals.set(k.who, (refusals.get(k.who) ?? 0) + 1);
  refuse(k);
  if (k.who && (refusals.get(k.who) ?? 0) >= FOR_GOOD) say('shut', cardOf(k));
}

/** Ask a friend who is in the world to leave it. Under this code they do not come back. */
export function removeFriend(id: PlayerId) {
  const link = play?.link(id), f = play?.friends.find((x) => x.id === id);
  if (!link || !f || get().role !== 'host') return;
  const who = inside.get(id);
  if (who) { refusals.set(who, FOR_GOOD); say('shut', f); }
  link.send({ t: 'bye', r: 'removed' });
  setTimeout(() => play?.putOut(id), 200);
}

/** Nobody is in this world any more, and it asks nobody in. */
function putAway(why: 'closed' | 'back') {
  window.removeEventListener('pagehide', pageGoes);
  const code = room?.code;
  room = null;
  unanswer();
  doors.clear();
  refusals.clear();
  inside.clear();
  expected.clear();
  play?.stop(why, why === 'back' ? code : undefined);
  play = null;
  turnBack();
  set({ role: 'solo', status: 'idle', problem: null, code: null, link: null, requests: [] });
}

export function closeWorld() {
  if (get().role !== 'host') return;
  if (room) closeRoom(room);
  dropDoor();
  putAway('closed');
  const { _sessionWorldId, addNotification } = useGameStore.getState();
  if (visited && _sessionWorldId && keptBeforeVisit()?.id === _sessionWorldId) addNotification?.('coop.putBack', 'info');
  visited = false;
}

/* ---------- the friend ---------- */

let attempt = 0;
/** The code whose mark this friend's host knows them by: the one they first came in by, though it has a new one since. */
let cameBy: string | undefined;
/** Go away from the door this browser stands at, if it stands at one. */
let leaveTheDoor = () => {};

/** A friend's world, sent and checked, and not entered yet. */
export interface Visit {
  world: WorldPart;
  /** Where to stand in it. */
  at: SavedSpot;
  /** And that is on the ship. */
  aboard: boolean;
  /** The host's own save of it, to know the host's other tab by. */
  slot: string | null;
  /** Whose it is: null for a world that is open to all. */
  host: Card | null;
  /** Go in, once the page has loaded the world. */
  enter(): void;
  leave(): void;
}

/** Knock at the world `asked` names, wait to be let in, and take what its host sends. Null when it did not happen; `useCoop` says why.
 *  `waits`: its host's page has just gone, and is mostly only loading again. */
export async function joinWorld(asked: string, waits = false, by?: string): Promise<Visit | null> {
  const mine = (attempt += 1);
  const still = () => mine === attempt;
  const fail = (problem: Problem) => { if (still()) set({ status: 'idle', waits: false, problem: waits && (problem === 'noanswer' || problem === 'gone') ? 'closed' : problem }); return null; };
  const code = normalizeCode(asked);
  if (!code) return fail('gone');
  set({ status: 'asking', problem: null, waits, code });
  const { name, colour } = get().card, who = await readWho(by ?? code);
  if (!still()) return null;
  cameBy = by ?? code;
  let made: Awaited<ReturnType<typeof offerLink>> | null = null;
  let ticket: Ticket | null = null;
  const leave = leaveTheDoor = () => { if (ticket) leaveDoor(ticket); ticket = null; };
  window.addEventListener('pagehide', leave);
  try {
    ourGame(); // now, while there is a wait anyway
    let link: Link | null = null;
    let misses = 0, noLine = false;
    // When the host had surely not answered yet: a page that stands still in another app hears of an answer long after it was given.
    let unanswered = 0;
    let until = Date.now() + (waits ? BACK_MS : WAIT_MS), lookedAt = Date.now(), back = false;
    const since = () => Date.now() - unanswered;
    for (;; await sleep(WAIT_POLL_MS)) {
      if (!still()) { leave(); made?.link.close(); return null; }
      const asked = Date.now();
      if (asked >= until && asked - lookedAt > LINK_MS && !back) { back = true; until = asked + WAIT_MS; } // it did not wait: it was away
      lookedAt = asked;
      if (asked >= until) { leave(); made?.link.close(); return fail(noLine ? 'offline' : 'noanswer'); }
      const first = !made;
      let said;
      try {
        // A knock stands two minutes, and can be lost to another friend's at the same moment: one that is gone is made again.
        if (!ticket) {
          made?.link.close();
          made = await offerLink(STRAIGHT);
          ticket = await knock(code, { name: { first: name[0], second: name[1], colour }, offer: made.offer, who });
          unanswered = asked;
          continue;
        }
        said = await waitAnswer(ticket);
        misses = 0;
        noLine = false;
      } catch (err) {
        const why = whyOf(err);
        noLine = why === 'offline';
        if (waits && noLine) continue; // its line was down a moment ago, and there is as long as the host is waited for
        if (first || !why || why === 'gone' || ++misses > MISSES) throw err; // else the knock still stands
        continue;
      }
      if (said.state === 'waiting') { unanswered = asked; continue; }
      const id = ticket?.id;
      ticket = null;
      if (said.state === 'gone') continue;
      if (said.state === 'refused') { made!.link.close(); return fail(said.why === 'full' ? 'full' : 'refused'); }
      if (!still() || !id) { made!.link.close(); return null; }
      if (since() > FRESH_MS) continue; // the host has waited for this knock and given it up: another
      set({ status: 'linking' });
      await made!.accept(said.sdp);
      link = made!.link;
      if (await opened(link, LINK_MS)) break;
      link.close();
      if (!still()) return null;
      if (since() > STANDS_MS) { set({ status: 'asking' }); continue; }
      // The two networks let no straight link through: both sides go to the relay, which knows this knock.
      link = byRelay(code, id, 'friend');
      if (await opened(link, RELAY_MS)) break;
      link.close();
      if (!still()) return null;
      if (since() > STANDS_MS + RELAY_MS) { set({ status: 'asking' }); continue; }
      return fail(link.spent ? 'relay' : link.alone ? 'lost' : 'link');
    }
    if (!still()) { link.close(); return null; }
    return await moveIn(link, { t: 'hello', v: SPEAKS, g: ourGame() }, still, fail);
  } catch (err) {
    leave();
    made?.link.close();
    console.warn('coop: could not join', err);
    return fail(whyOf(err) ?? 'link');
  } finally { window.removeEventListener('pagehide', leave); }
}

/** Say hello over a link that is up, and take what whoever leads the world sends. */
async function moveIn(link: Link, hello: Message, still: () => boolean, fail: (problem: Problem, world?: unknown) => null): Promise<Visit | null> {
  const reply = new Promise<({ t: string } & Heard<'welcome'> & Heard<'no'>) | null>((done) => {
    link.onMessage = (m) => { if (m.t === 'welcome' || m.t === 'no') { link.onMessage = null; done(m); } }; // the rest waits in the link
    link.onClose = () => done(null); // the host's page went away
  });
  link.send(hello);
  const w = await Promise.race([reply, sleep(120_000).then(() => null)]); // a big world over a slow line
  if (!still()) { link.close(); return null; }
  if (!w) { link.close(); return fail('lost'); }
  const world = w.t === 'welcome' && w.v === SPEAKS ? readWorldPart(w.world, SHARED_STATE) : null;
  const { id, players, state } = w, open = w.led === true;
  const name = open && typeof w.name === 'string' ? w.name : '', elsewhere = !!name && rememberWorld(name, isInt(w.mine) ? w.mine : 0);
  let laid = 0;
  const { x, y, z, stood: firm } = isObject(w.at) ? w.at : {};
  const at = [x, y, z];
  if (!world || !isInt(id) || !isPlace(at)) {
    link.close();
    return fail(w.t === 'no' ? (w.why === 'full' || w.why === 'gone' || w.why === 'removed' ? w.why : 'version') : 'version', w.name);
  }
  set({ lessBuilt: w.less === true, started: Array.isArray(w.copies) ? { copies: copiesOf(w.copies) } : null });
  if (isInt(w.colour) && COLOURS[w.colour]) set({ card: { ...get().card, colour: w.colour } });
  set({ status: 'loading', role: 'guest', open, link: name ? `${location.origin}/?open=${name}` : null });
  if (isVillage(name)) inVillage(name, openWorldOf);
  const enter = () => {
    const p = play = createPlay({ host: false, led: open ? { built: (n) => buildsIn(name, laid += n), renamed: (now) => { if (!isVillage(now)) return; inVillage(now, get().link?.split('=').pop()); set({ link: `${location.origin}/?open=${now}` }); useGameStore.getState().addNotification?.('coop.village.linkNew', 'info'); }, copied: (copies) => { set({ started: { copies } }); } } : undefined, card: get().card, changed, said: say, ended: end, moved: open ? undefined : doorMoved });
    p.enter(link, { id, players, state });
    if (open) welcomeAmong(name, elsewhere);
    const since = Date.now();
    link.onClose = () => {
      // The goodbye of a page that goes is its last word, and on a poor line the line's own end overtakes it: whoever was in waits at the door as if they had
      // heard it, and is let in unasked. A line that breaks as soon as it is up would only load this page over and over.
      if (!open && !link.spent && Date.now() - since > HELD_MS && comesBack()) { end('back', undefined, 'lost'); return; }
      end(link.spent ? 'relay' : 'lost');
      if (open && get().problem === 'lost') void backToOpen(link.cut);
    };
    keepGoing(p);
    window.addEventListener('pagehide', pageWent);
  };
  const host = (Array.isArray(players) ? players : []).find((p) => p?.id === 0) ?? {};
  return { world, at: { x: at[0], y: at[1], z: at[2], ...(firm === true && { stood: true as const }) }, aboard: w.aboard === true, slot: typeof w.slot === 'string' && w.slot.length <= SLOT_MOST ? w.slot : null, host: open ? null : { name: cleanName(host.name), colour: isInt(host.colour) ? host.colour : 0 }, enter, leave: link.close };
}

/** What somebody is told who comes in: which world it is when it is not the one they wanted, and the first time what the game is about. */
function welcomeAmong(name: string, elsewhere: boolean) {
  const say = (...line: Parameters<NonNullable<GameState['addNotification']>>) => useGameStore.getState().addNotification?.(...line);
  if (openWorldOf && openWorldOf !== name && !toVillage) say('coop.world.other', 'info'); else if (elsewhere && !openWorldOf) say('coop.homeFull', 'info');
  try { if (localStorage.getItem(TOLD) || localStorage.getItem('crafty_onboarded')) return; localStorage.setItem(TOLD, '1'); } catch { return; }
  setTimeout(() => say('notice.tip.loop', 'info'), 4000);
  setTimeout(() => say('notice.tip.dodge', 'info'), 12_000);
}
/** To the door of the open worlds again by itself once they answer, not all at the same moment; once in five minutes, or a world that keeps putting them out would never let go. `asked`: the
 *  world itself said that they come again, as when a village goes back a day. */
async function backToOpen(asked = false) {
  const KEY = 'crafty.cameBack';
  try { if (!asked && Date.now() - Number(sessionStorage.getItem(KEY)) < 300_000) return; sessionStorage.setItem(KEY, String(Date.now())); } catch { return; }
  for (let i = 0; i < 40 && get().status === 'ended'; i++) {
    await sleep(1000 + Math.random() * 2000);
    if (get().status === 'ended' && await openToAll().catch(() => false)) return knockAgain();
  }
}

/** Into a world open to strangers, whichever has room. Null when it did not happen; `useCoop` says why. */
export async function joinOpenWorld(): Promise<Visit | null> {
  const mine = (attempt += 1);
  const still = () => mine === attempt;
  const fail = (problem: Problem) => { if (still()) set({ status: 'idle', problem }); return null; };
  set({ status: 'asking', problem: null, open: true, hidden: new Set() });
  try {
    ourGame();
    if (!await openToAll()) return fail('closed');
    // A world takes only so many new people from one place in a day, a school's or a phone company's too: another one may have room for them.
    const not: string[] = [];
    for (;;) {
      const link = await openLink(not, not.length ? null : openWorldOf), tries = not.length;
      if (typeof link === 'string') { if (link === 'gone' && openWorldOf) forgetVillage(openWorldOf); return fail(link); }
      if (!still()) { link.close(); return null; }
      const visit = await moveIn(link, { t: 'hello', v: SPEAKS, g: ourGame(), who: openWho(), card: get().card }, still, (problem, world) => {
        if ((problem === 'gone' || problem === 'removed') && openWorldOf) forgetVillage(openWorldOf);
        if (problem !== 'full' || typeof world !== 'string' || !/^open-\d{1,4}$/.test(world) || not.includes(world) || tries === 3) return fail(problem);
        not.push(world);
        return null;
      });
      if (not.length === tries) return visit;
    }
  } catch (err) {
    console.warn('coop: no way into the open world', err);
    return fail('offline');
  }
}

/** The world came and could not be opened here. */
export const failJoin = (problem: Problem) => set({ status: 'idle', role: 'solo', problem });

/** In a world open to strangers: see and hear nothing of a player from now on, or again. An agent also stops following. */
export function hide(id: PlayerId, on = true) {
  play?.about(id, on ? 'hide' : 'show');
  if (on) set({ lessBuilt: true });
}
/** Tell the world's server of somebody who spoils it. Whoever enough players report is put out for a day. */
export function report(id: PlayerId) { play?.about(id, 'report'); hide(id); }
/** What stands nearest to this player goes from their screen with all that its builder built, who is reported, here or gone. */
export function hideBuilds() { play?.about(0, 'builds'); set({ lessBuilt: true }); }
export function showBuilds() { play?.about(0, 'allBuilds'); set({ lessBuilt: false }); }
/** Of whoever started a village. All in it are told its new link, and to go back brings everybody's page in again. */
export const putOutFor = (id: PlayerId) => play?.about(id, 'out');
export const newLink = () => play?.about(0, 'link');
/** `at`: the hour of the copy. */
export const goBackTo = (at: number) => play?.about(at, 'back');
export const endVillage = () => { endsIt = true; play?.about(0, 'end'); };
let endsIt = false;
/** Back to the village and its fire, from wherever this player is stuck. */
export const toHearth = () => useGameStore.setState({ resumeSpawn: { x: 0.5, y: HEARTH_Y + 2, z: 6.5 } });

/** Higher than this over the land a friend is on an island of the sky: each has its own way up, and whoever came to it by another would stand there
 *  with no part in what is played on it. */
const IN_THE_SKY_M = 30;
/** To a friend's side, wherever they are: two who had lost each other looked for minutes, and one gave up (playtest, 1 Jan 2027). Answers null, or
 *  why not. Whether this player may leave where they are is the caller's to ask (ui/map/places.ts). */
export function goTo(id: PlayerId): Line | null {
  const f = play?.friends.find((o) => o.id === id);
  if (!f || f.here === false || !f.seen || f.away || !f.alive) return 'coop.goTo.gone';
  if (f.deck?.on || (!f.deck && f.y - (surfaceBlockAt(f.x, f.z).groundY as number) > IN_THE_SKY_M)) return 'coop.goTo.up';
  if (!f.deck && (!f.grounded || f.gliding)) return 'coop.goTo.not';
  // She sails on meanwhile, and there is no floor to wait for where she was.
  const aboard = f.deck ? GameMethods.ship?.joins() : null, there = aboard ?? { x: f.x, y: f.y - EYE_HEIGHT_M, z: f.z };
  useGameStore.setState({ resumeSpawn: aboard ?? { ...there, stood: true } });
  // The land there may not be on this page yet, so a place beside them is looked for once it is.
  const off = f.deck ? null : useGameStore.subscribe((s) => {
    if (s.resumeSpawn) return;
    off!();
    const feet = { x: f.x, y: f.y - EYE_HEIGHT_M - FEET_M, z: f.z }, at = s.getMobFloor && Math.hypot(there.x - f.x, there.z - f.z) < 3 ? besidePlayer(s.getMobFloor, feet, f.yaw + Math.PI / 2, BESIDE_M) : null;
    if (at) queueMicrotask(() => useGameStore.setState({ resumeSpawn: { x: at.x, y: at.y + FEET_M, z: at.z } }));
  });
  return null;
}

/** Stop knocking. The page may go on with this player's own world, and nothing of the door is to be seen there. */
export function giveUp() {
  attempt += 1;
  leaveTheDoor();
  turnBack();
  set({ status: 'idle', waits: false, problem: null, code: null, open: false });
}

/** The friend's world is built and they have pressed Start: the others see them from now. Whether that was this moment. */
export function arrive() {
  if (get().role !== 'guest' || get().status !== 'loading') return false;
  play?.here();
  set({ status: 'playing' });
  return true;
}

/** Where this player stands in the friend's world, to come back to: a line that broke, or a host's page that loaded again, takes nobody out of
 *  the hall they are in. The dead come in beside the host. */
function stoodAt(): Left | null {
  const s = useGameStore.getState(), { x, y, z, stood: firm } = savePosition(s);
  // Not there yet: whoever came for the first time comes in beside the host again, and whoever was on their way back still is.
  if (get().status === 'loading' && !company.cameBack) return null;
  if (company.cameBack === 'aboard') return { x, y, z, aboard: true };
  return s.isAlive === false ? null : GameMethods.ship?.bears({ x, y, z }) ? { x, y, z, aboard: true } : { x, y, z, ...(firm && { stood: firm }) };
}

/** The host has asked for a new code: this page comes back by it, should it load again or its line break. */
function doorMoved(to: unknown) {
  const code = normalizeCode(to);
  if (!code) return;
  set({ code });
  history.replaceState(null, '', `${location.pathname}?join=${code}`);
  if (document.visibilityState === 'hidden' && get().status === 'playing') keepWait(code, true, stoodAt(), cameBy); // what it left as it went out of sight has the old one
}

// The visit is over but the page still stands in the host's world, so the player is told, and goes home by a load.
function end(why: Problem, moved?: unknown, tell: string = why) {
  if (!play || get().role !== 'guest') return;
  window.removeEventListener('pagehide', pageWent);
  if (tell !== 'page') dropWait(); // what a page out of sight had left for its next
  play.stop(tell);
  play = null;
  const s = useGameStore.getState();
  s.saveActiveWorld(savePosition(s));
  // The world on the page is nobody's now: it stops, the pointer is given back, and every save still goes home. Not one of a hero who plays on in another
  // tab: that tab would take it for somebody else at the same hero, and stop.
  if (why === 'elsewhere' && net.save) net.save = () => true;
  setNetRole('solo');
  useGameStore.setState({ visitOver: true });
  const here = get().link?.split('=').pop();
  if ((why === 'gone' || why === 'removed') && isVillage(here)) forgetVillage(here);
  set({ status: 'ended', problem: why === 'gone' && endsIt ? 'ended' : why });
  // The host's page may be a newer game when it is back, so this one loads again too, and waits at the door.
  const code = why === 'back' ? normalizeCode(moved) ?? get().code : null;
  if (!code) return;
  history.replaceState(null, '', `${location.pathname}?join=${code}`);
  void backToDoor(code, stoodAt());
}

let goesHome = false;
/** Load this page again, at the host's door, once its own line is up: with none a load ends at the browser's "no internet", and on a first visit nothing is kept.
 *  `asked`: the player pressed for it. */
async function backToDoor(code: string, at: Left | null, asked = false) {
  const keep = () => keepWait(code, asked, at, cameBy);
  keep(); // should they load it themselves meanwhile, or a phone let the page go
  let until = Date.now() + EXPECTS_MS, lookedAt = Date.now();
  while (!await reaches()) {
    if (goesHome) return;
    const now = Date.now();
    if (now - lookedAt > LINK_MS) until = now + EXPECTS_MS; // it did not wait: it was asleep
    lookedAt = now;
    if (now > until) { set({ problem: 'lost' }); return; } // the host asks again about who comes later than that
    set({ problem: 'noline' });
    await sleep(WAIT_POLL_MS);
  }
  if (goesHome) return;
  keep();
  location.reload();
}

/** Whether a page whose line broke goes back by itself: three times in five minutes, or something is wrong that another load does not mend. */
function comesBack(): boolean {
  const KEY = 'crafty.brokeAt', now = Date.now();
  try {
    const were = (JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as unknown[]).filter((t): t is number => typeof t === 'number' && now - t < 300_000);
    if (were.length >= 3) return false;
    sessionStorage.setItem(KEY, JSON.stringify([...were, now]));
    return true;
  } catch { return false; }
}

/** The page goes: closed, or only loading again (F5, graphics that were lost), and then it knocks by itself. */
function pageWent() {
  const { role, code, open } = get();
  if (role !== 'guest') return;
  if (code && !open) keepWait(code, true, stoodAt(), cameBy);
  end('left', undefined, 'page');
}

export function leaveWorld() {
  if (get().role === 'guest') end('left');
}

/** Back to the player's own world. */
export function goHome() {
  leaveWorld();
  goesHome = true;
  dropWait();
  location.assign(location.pathname);
}

/** To the same friend's door, which the address still names. */
export function knockAgain() {
  const { code, open } = get();
  if (code && !open) void backToDoor(code, stoodAt(), true); else location.reload();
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
