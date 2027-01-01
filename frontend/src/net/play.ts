// play.js — friends in one world, once their browsers are linked: who is here, where they are, and every message's way.
//
// The host's browser holds a link to each friend and passes on what one friend's says about the others; a friend's holds
// one, to the host (docs/superpowers/decisions.d/2026-12-23-coop-shape.md). Twenty times a second each side sends a state
// packet (net/codec.js) that may be lost; everything that must arrive goes over the other channel as JSON, routed by its
// `t` to the world (net/worldSync.js), the mobs (net/mobSync.js) or here.
import { travelPose } from '../travel/travel.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { deeds } from '../game/playerDeeds.js';
import { Vector3 } from 'three';
import { BASE_CAPSULE, BEAST_FORMS } from '../game/beasts.js';
import { CONTROLLER_OFFSET } from '../game/kinematicMove.js';
import { getItemSlot } from '../game/equipment.js';
import { plusOf, plusTold } from '../game/plus.ts';
import type { Point, Triple } from '../types/place.ts';
import { allowance, WORDS_PER_S } from './allowance.ts';
import { encodeState, decodeState, hold, mobRoom, newer, P } from './codec.ts';
import type { BossState, DeckPlace, PlayerState } from './codec.ts';
import type { Link } from './link.ts';
import { cleanName, COLOURS } from './names.ts';
import { dispatch, isInt, isObject, isPlace } from './messages.ts';
import { copiesOf } from './village.ts';
import type { Card, Handlers, Heard, Message, Messages, Named, PlayerId } from './messages.ts';
import { me, setAway, setFriends } from './players.ts';
import type { Player } from './players.ts';
import { mayAgain, mayFlash } from './gentle.ts';
import { net, setNetRole } from './role.ts';
import { LED_ACTS } from './shared.ts';
import { dragonFeed } from './dragonFeed.ts';
import { bossCombat, strainNow } from '../game/bossCombat.js';
import { worldNow } from '../game/worldClock.js';
import { createMobSync } from './mobSync.ts';
import { createPartySync, type Pass } from './partySync.ts';
import { createDuelRun } from './duelRun.ts';
import { createCarry } from './carry.ts';
import { createLift } from './lift.ts';
import { createWorldSync, type Hands } from './worldSync.ts';
import type { Ways } from './ways.ts';
import { createVesselSync, isVesselPacket } from './vesselSync.ts';
import { GameMethods } from '../GameMethods';
import { playerFight } from '../fight/playerFight.ts';
import { movesTold, ownActing, rodNow, type Acting } from '../fight/friendFight.ts';
import { eyeOf } from '../render/playerEye.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { heroIndex, useOwnHero } from '../game/heroes.ts';
import { lookCode, lookTold, useOwnLook } from '../game/looks.ts';
import { armourLook, armourTold, BARE, inHat } from '../game/armour.ts';

export const MAX_PLAYERS = 5;
/** The most a world that leads itself has seats for (src/open/leader.ts; cloud/budget.ts SEATS sends no more there). */
export const MOST_SEATS = 24;
const SEND_MS = 50;
const SLOWEST_MS = 400;
const ROLL_MS = 250;
const SETTLE_MS = 1000;
/** A host that has not answered in this long is not hearing. */
const DEAD_LINE_MS = 2000;
/** How far behind a friend is drawn: two packets and a little, so one lost packet leaves no gap. More on a line whose packets
 *  come seldom or unevenly (Friend `behind`), and never more than MOST_BEHIND_MS. */
const BEHIND_MS = 110;
const MOST_BEHIND_MS = 900;
/** Past the newest packet a friend runs on this long the way they were going, then stops. */
const AHEAD_MS = 150;
/** A packet this much later than the quickest is no jitter: the link itself has become slower. */
const SLOWER_MS = 100;
/** What one browser may say in a second (WORDS_PER_S) in a world open to strangers, whose every message its server pays for. */
const MAX_FROM_STRANGERS = 120;
/** The step off a deck under way is spread over about this. */
const SLIP_MS = 160;
/** The eye over the soles, m, as a player's own body has it (net/ui/Friends.jsx EYE_OVER_FEET_M). */
export const EYE_OVER_SOLES_M = EYE_HEIGHT_M + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + CONTROLLER_OFFSET;
const _at = new Vector3();
const JUMP_M = 12; // further than anyone moves between two packets: they were put there
/** One who was put somewhere else twice in so long, gone and there again, stays till it is over: before the eye that is a flicker. */
const JUMPS_MS = 900;
/** In a world open to strangers, whoever is hidden sees nothing more of the one who hid them, for at least this long: let go and hidden again
 *  without end, that one would blink before their eyes. */
const VEILED_MS = 5000;
/** Pings shown, whoever they are from, no closer together than this. */
const PINGS_APART_MS = 400;
/** Programs that point have a turn of their own, so that they never take a person's. */
const mayShow = (f: Friend) => (f.agent ? mayAgain('ping.agent', 5 * PINGS_APART_MS) : mayAgain('ping', PINGS_APART_MS));
/** What somebody wears changes no oftener: every page draws them anew for it. */
const DRESS_MS = 500;
/** How often a level over a head may rise, and by how much: a changed page could count with it, or say a word. */
const GROWS_MS = 30_000, GROWS_BY = 3;
/** What a body is changes no oftener than this, ms, whatever its packets say: it comes and goes on the screen with it. What came too soon is
 *  in the next packet still. */
const TURNS_MS = { alive: 600, gliding: 500, away: 500 } as const;
/** And what it does begins no oftener: a hand is raised with each, a beast's heart glows and a dragon breathes. */
const DEEDS_MS = 330, HURTS_MS = 420;
/** How much light each throws, m: a spell in the hand, a beast's heart, a dragon's fire. */
const HAND_M = 0.4, HEART_M = 1.6, FIRE_M = 6;
/** A dragon's fire goes on so long after the last word of it. */
export const BREATH_MS = 750;
const SPELLS = ['fireball', 'iceball', 'lightning', 'arcane'];
/** The names of what a state packet tells by number: both pages must hold the same (net/sameGame.ts). */
export const listsTold = () => `${SPELLS.join()};${movesTold()}`;
export const EMOTE_GAP_MS = 700;

/** What carries whoever is at `d`: the ship, the giant or the Isleback; null where this browser has none. */
export const deckOf = (d: DeckPlace | null) => (d ? (d.on ? GameMethods.mission?.deck(d.on) : GameMethods.ship) ?? null : null);
interface Moment { at: number; x: number; y: number; z: number; yaw: number; pitch: number; deck: DeckPlace | null; act: number; acts: number; actMs: number }

/** A friend as net/ui/Friends.jsx draws them and net/players.ts counts them. */
export interface Friend extends Player, Acting {
  name: Card['name'];
  colour: number;
  /** A program plays them, which only a world that a server leads can say (src/open/). */
  agent: boolean;
  /** Which hero they are (game/heroes.ts). */
  hero: number;
  /** The armour they are seen in (game/armour.ts). */
  armour: string;
  /** The colours of their cloth, skin and hair (game/looks.ts lookCode). */
  dyes: string;
  yaw: number;
  pitch: number;
  grounded: boolean;
  dodging: boolean;
  /** On a glider (FriendKite.jsx). */
  gliding: boolean;
  /** How they are fishing (net/codec.ts). */
  rod: number;
  away: boolean;
  beast: string | null;
  weapon: string | null;
  plus: number;
  level: number;
  /** 0 to 1. */
  health: number;
  spell: string | null;
  swingAt: number;
  swingStep: number;
  /** As it is told, 0 to 2 (net/codec.ts). */
  guard: number;
  heavy: boolean;
  castAt: number;
  hurtAt: number;
  /** When what they do lit up here, for as much of it as there was room (gentle.ts): the spell in their hand or their beast's heart, the wound that
   *  whitens it, their dragon's fire. */
  litAt: number;
  whiteAt: number;
  fireAt: number;
  emote: { kind: string; at: number } | null;
  /** Where they are on the ship's decks or on a back that carries them, in its own space; x, y, z and yaw above follow from it. */
  deck: DeckPlace | null;
  /** They are in the world: a packet of theirs has come. */
  seen: boolean;
  /** They said so, to the leader. */
  here?: boolean;
  /** On a guest's page: they came after this player, who is told so once they are seen. */
  coming?: boolean;
  /** They said goodbye, or were put out: a line that ends otherwise has broken. 'page': only their page went, and it may be loading again. */
  gone?: true | 'page';
  /** What they last said they wear, for whoever comes later; when that changed; and what they have said since, too soon to be shown. */
  look?: Messages['look'];
  dressedAt: number;
  grewAt: number;
  /** When each of TURNS_MS last changed. */
  turned: Partial<Record<keyof typeof TURNS_MS, number>>;
  /** Their page said that it goes out of sight too soon after that: so it is once the time is up, for it may say no more. Only its next word takes it
   *  back, and no packet that was still on its way. */
  goes: boolean;
  asked?: Heard<'look'> | null;
  /** What they ride, hang from or fish with, as they last told it. */
  ways: Ways;
  // Not drawn: the packets still to be shown, how the friend's clock stands to this one, the counts last seen.
  track: Moment[];
  /** What is left of the step from her deck to the world's ground, or back, m. */
  slip: Point;
  ahead: number;
  /** ms behind their clock they are drawn, so that the next packet is mostly here before the last one runs out. */
  behind: number;
  swings: number | null;
  casts: number | null;
  hurts: number | null;
  emoteAt: number;
  pointAt: number;
  /** When they were last put somewhere else, and the time before. */
  jumpedAt: [before: number, last: number];
}
/** What the HUD is told: who, and for a ping, where. */
export type Said = Pick<Friend, 'name' | 'colour' | 'gone'> & { id?: PlayerId } & { agent?: boolean } & { emote?: { kind: string } | null; at?: Triple };

/** How a friend went: home, by a line that would not mend, or because the relay's day is used up. */
type Gone = 'left' | 'page' | 'lost' | 'spent';
interface Deps {
  /** This browser leads. A guest is given its id and the others by the host's welcome. */
  host: boolean;
  /** The world leads itself: a server is its host, with no player of its own, and runs every monster (src/open/leader.ts). */
  led?: { /** So many blocks that this player put there stand. */ built?: (n: number) => void; /** How hard somebody's light blow is there (mobSync.ts). */ blowOf?: (p: Pick<Player, 'level' | 'weapon' | 'plus'>) => number; hands?: Hands; /** What a player may show: here a program is told of it. */ signs?: readonly string[]; /** Which of what a player's powers show the others see. */ shows?: Pass; about?: (from: PlayerId, of: PlayerId, what: Messages['about']['y']) => void; /** The village has another link now. */ renamed?: (name: string) => void; /** It has another copy: said to whoever started it. */ copied?: (copies: [at: number, blocks: number][]) => void };
  id?: PlayerId;
  /** This player's own. */
  card: Card;
  /** Someone came, left or changed how they look. */
  changed: (friends: Friend[], hidden: ReadonlySet<PlayerId>) => void;
  said?: (what: 'join' | Gone | 'emote' | 'ping', by: Said) => void;
  /** The host's: a friend's line broke or their page went, before they were seen here too, and they may be back in a moment. */
  went?: (f: Friend) => void;
  /** The host said goodbye; 'back': for a moment, and may be at the door `code` again. */
  ended?: (why: 'closed' | 'removed' | 'spent' | 'used' | 'idle' | 'back' | 'gone' | 'elsewhere', code?: unknown) => void;
  /** The host's door has a new code. */
  moved?: (code: unknown) => void;
}

const isColour = (c: unknown): c is number => isInt(c) && c >= 0 && c < COLOURS.length;
const levelOf = (l: unknown) => (isInt(l) && l > 0 && l < 1000 ? l : 1);
const isWord = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9_]{0,40}$/i.test(v);
const tenth = (v: number) => Math.round(v * 10) / 10;
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

function newFriend({ id, name, colour, a }: { id: PlayerId; name?: unknown; colour?: unknown; a?: unknown }): Friend {
  return {
    id, agent: a === true, self: false, name: cleanName(name), colour: isColour(colour) ? colour : id % COLOURS.length,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: false, grounded: true, dodging: false, gliding: false, rod: 0, away: false,
    beast: null, hero: 0, armour: BARE, dyes: '', weapon: null, plus: 0, level: 1, health: 1, spell: null, swingAt: 0, swingStep: 0, guard: 0, heavy: false, castAt: 0, hurtAt: 0, litAt: 0, whiteAt: 0, fireAt: 0, act: 0, acts: 0, actMs: 0,
    emote: null, deck: null, seen: false, ways: {},
    track: [], slip: { x: 0, y: 0, z: 0 }, ahead: Infinity, behind: BEHIND_MS, swings: null, casts: null, hurts: null, emoteAt: -Infinity, pointAt: -Infinity, jumpedAt: [-Infinity, -Infinity], dressedAt: -Infinity, grewAt: -Infinity, turned: {}, goes: false,
  };
}

const named = (f: Friend): Named => ({ id: f.id, name: f.name, colour: f.colour, ...(f.agent && { a: true }) });

// A friend's number begins the ids of the mobs they made, and those outlive the visit: so it goes on from one opening of
// the world to the next, and comes round to one that was given before only after 255 friends.
let lastId = 0;

/** In a world of strangers, a place somebody points out is shown to those about them: a friend's world shows it to all. */
const POINTS_TO_M = 150;
export type Play = ReturnType<typeof createPlay>;

/** One session. */
export function createPlay({ host, led, id = 0, card, changed, said = () => {}, went = () => {}, ended = () => {}, moved = () => {} }: Deps) {
  const bodiless = host && !!led;
  const friends: Friend[] = [];
  const links = new Map<PlayerId, { link: Link; seq: number | null }>();
  let seq = 0;
  let sentAt = -Infinity, rolledAt = -Infinity, settledAt = -Infinity;
  let hurts = 0, hurtT: number | null = null;
  let lastLook = '';
  let over = false;

  const send = (to: PlayerId, msg: Message) => { links.get(host ? to : 0)?.link.send(msg); };
  const friend = (fid: unknown) => friends.find((f) => f.id === fid);
  const self = { away: false };
  const everyone = (): Player[] => {
    const m = me();
    if (bodiless) return friends.filter((f) => f.seen);
    return [{ id: m.id, self: true, x: m.x, y: m.y, z: m.z, alive: m.alive, away: self.away }, ...friends.filter((f) => f.seen)];
  };
  /** Whether what `fid` says may come late and all at once: a guest hears everybody by the host's line. */
  const mends = (fid: PlayerId) => !!links.get(host ? fid : 0)?.link.mends;
  const mobs = createMobSync({ host, self: () => id, send, friends: () => friends.filter((f) => f.seen), everyone, mends, led: !!led, blowOf: led?.blowOf });
  // The world goes to everyone linked, those still loading it too: what changes meanwhile must not be missed.
  const linked = () => (host ? [...links.keys()].map((k) => friend(k) ?? { id: k, x: 0, y: 0, z: 0 }) : []);
  /** Where this player stands, said with what they do to the world where the host may hear of it only when they are far away. */
  const stands = (): { p?: Triple } => { if (!mends(0)) return {}; const m = me(); return { p: [tenth(m.x), tenth(m.y), tenth(m.z)] }; };
  const world = createWorldSync({ host, send, friends: linked, mends, stands, hands: led?.hands, open: !!led, built: led?.built });
  dragonFeed.reset();
  if (host) net.dragonMove = (m, a, w) => { for (const f of friends) send(f.id, { t: 'dragon', m, a, w }); };
  // Strangers are not shown each other's squads, nor what they ride and throw: a server that leads the world drops that word, and would count it.
  const party = createPartySync({
    host, mends, pass: led?.shows,
    tell: (msg, but) => { if (!host) { if (!led || (msg.t !== 'pack' && msg.t !== 'way')) send(0, msg); } else for (const f of friends) if (f.id !== but && f.here && !veiled(f.id, but)) send(f.id, msg); },
    goes: (who, k, a) => { const f = friend(who); if (!f) return; if (a) f.ways[k] = a; else delete f.ways[k]; },
    under: (who) => { const f = friend(who); return f?.alive && f.ways.ride ? GameMethods.underRider?.(f) ?? null : null; },
  });
  const duel = createDuelRun(), lift = createLift(), carry = createCarry();
  const vessels = createVesselSync({ host, self: () => id, peers: () => [...links].filter(([k]) => !host || friend(k)?.seen).map(([k, { link }]) => ({ id: k, link })) });
  let tickedAt = 0, glidedAt = 0;
  /** Whom this player does not want to see, in a world open to strangers. */
  const hidden = new Set<PlayerId>(), hides = (i: unknown) => hidden.has(i as PlayerId);
  /** At the server: who sees nothing of whom, since when, and whether that one has let them see again since. */
  const veils = new Map<PlayerId, Map<PlayerId, { at: number; ends: boolean }>>(), veiled = (who: PlayerId, of: PlayerId | undefined) => !!veils.get(who)?.has(of!);
  function veil(who: PlayerId, by: Friend) {
    const all = veils.get(who) ?? new Map<PlayerId, { at: number; ends: boolean }>(), had = all.get(by.id);
    veils.set(who, all);
    all.set(by.id, { at: had?.at ?? performance.now(), ends: false });
    if (!had) send(who, { t: 'left', i: by.id });
  }
  function unveil(now: number) {
    for (const [who, all] of veils) for (const [i, v] of all) {
      const by = friend(i);
      if (!v.ends || !by || now - v.at < VEILED_MS) continue;
      all.delete(i);
      send(who, { t: 'join', f: named(by) });
      if (by.look) send(who, { t: 'look', ...by.look, i });
      if (veiled(i, who)) send(who, { t: 'about', i, y: 'hide' }); // their page forgot whom it hides when that one went
      for (const to of [i, who]) send(to, { t: 'again' }); // and each page forgot what stands and is held of the other's
    }
  }
  const publish = () => { for (const f of friends) f.hidden = hidden.has(f.id); setFriends(friends, id); changed(friends, hidden); };

  /* ---------- what this player does ---------- */

  const spellIndex = (spell: string | null) => Math.max(0, SPELLS.findIndex((k) => k === spell));
  function flags() {
    const s = useGameStore.getState();
    return (s.isAlive !== false ? P.alive : 0) | (deeds.grounded ? P.grounded : 0) | (deeds.dodging ? P.dodging : 0)
      | (self.away ? P.away : 0) | (deeds.heavy ? P.heavy : 0) | (travelPose.mode === 'glide' ? P.gliding : 0) | P.playing;
  }
  function selfPacket(): PlayerState {
    const s = useGameStore.getState();
    const m = me(), fight = ownActing();
    const t = s.lastHitDir?.t ?? null;
    if (t !== hurtT) { hurtT = t; if (t !== null) hurts += 1; }
    const r = s.gameCamera && eyeOf(s.gameCamera).rotation; // the picture's own turn round the hero is no turn of theirs
    return {
      id, x: m.x, y: m.y, z: m.z, yaw: playerFight.facing(r?.y ?? 0), pitch: r?.x ?? 0, flags: flags(), health: s.maxHealth > 0 ? s.playerHealth / s.maxHealth : 1,
      swings: deeds.swings, step: deeds.step, guard: playerFight.guarding, rod: rodNow(), casts: deeds.casts, spell: spellIndex(s.activeSpell), hurts, act: self.away ? 0 : fight.act, acts: fight.acts, actMs: fight.actMs,
      deck: GameMethods.ship?.deckPlace() ?? GameMethods.mission?.deck('giant')?.deckPlace() ?? GameMethods.mission?.deck('isle')?.deckPlace() ?? null,
    };
  }
  /** What changes seldom goes over the sure channel, when it does. */
  function look() {
    const s = useGameStore.getState();
    const l: Messages['look'] = { w: s.equipment?.weapon ?? null, p: plusOf(s.weaponTemper, s.equipment?.weapon) || undefined, l: s.level, b: s.beastFormActive ? s.activeBeastForm : GameMethods.powers?.body() ?? null, h: useOwnHero.getState().hero, a: inHat(armourLook(s.equipment), useOwnLook.getState().look.hat), c: lookCode(useOwnLook.getState().look) };
    const text = JSON.stringify(l);
    if (text === lastLook) return;
    lastLook = text;
    if (host) for (const f of friends) send(f.id, { t: 'look', ...l, i: 0 }); else send(0, { t: 'look', ...l });
  }
  function wear(f: Friend, { w, p, l, b, h, a, c }: Heard<'look'>) {
    f.hero = heroIndex(h);
    f.armour = armourTold(a);
    f.dyes = lookCode(lookTold(c));
    f.weapon = typeof w === 'string' && getItemSlot(w) === 'weapon' ? w : null;
    f.plus = f.weapon ? plusTold(p) : 0;
    f.beast = typeof b === 'string' && (Object.hasOwn(BEAST_FORMS, b) || b === 'giant' || b === 'dragon') ? b : null;
    const level = levelOf(l), now = performance.now();
    if (level === f.level || (f.look && (level < f.level || now - f.grewAt < GROWS_MS))) return false;
    f.level = f.look ? Math.min(level, f.level + GROWS_BY) : level;
    f.grewAt = now;
    return true;
  }

  /** `f` says what they wear: shown, and by the host told to the others, when it is another thing than it was, the last word after a while. */
  function dress(f: Friend | undefined, l: Heard<'look'>) {
    if (!f) return;
    f.asked = l;
    const now = performance.now();
    if (now - f.dressedAt < DRESS_MS) return;
    const was = JSON.stringify(f.look), moved = wear(f, l);
    f.asked = levelOf(l.l) > f.level ? l : null;
    f.look = { w: f.weapon, p: f.plus || undefined, l: f.level, b: f.beast, h: f.hero, a: f.armour, c: f.dyes };
    if (JSON.stringify(f.look) === was) return;
    f.dressedAt = now;
    if (moved) publish();
    if (host) for (const o of friends) if (o !== f && !veiled(o.id, f.id)) send(o.id, { t: 'look', ...f.look, i: f.id });
  }

  /** The dragon while it fights, for net/codec.js. */
  function dragon(): BossState | null {
    if (!host || !bossCombat.active || !(bossCombat.health > 0)) return null;
    const t = worldNow();
    return { ...bossCombat.position, yaw: bossCombat.yaw, stagger: Math.max(0, bossCombat.staggerUntil - t), down: Math.max(0, bossCombat.knockdownUntil - t), strain: strainNow(bossCombat, t) };
  }

  function broadcast(now: number) {
    const boss = dragon();
    const mine = bodiless ? [] : [selfPacket()];
    const at = me();
    const state = (peer: Pick<Player, 'id' | 'x' | 'y' | 'z'> & { all?: boolean }, players: PlayerState[]) => {
      const link = links.get(peer.id)?.link;
      // A page drawing a few frames a second hears about one message between two of them: told twenty times a second it
      // fell further behind with each, until its friend stood where they had been ten seconds ago. Told less, it keeps up.
      if (!link || now - link.toldAt < Math.max(link.every ?? 0, Math.min(link.rtt / 4, SLOWEST_MS)) - 4) return;
      link.toldAt = now;
      const buf = encodeState({ seq, time: now, world: worldNow(), origin: peer.all ? at : peer, players, mobs: mobs.snapshot(peer, mobRoom(players.length)), boss });
      link.sendFast(buf);
    };
    seq = (seq + 1) & 0xffff;
    if (!host) { state({ id: 0, x: at.x, y: at.y, z: at.z, all: true }, mine); return; }
    for (const f of friends) {
      if (!f.seen) continue;
      state(f, [...mine, ...friends.filter((o) => o !== f && o.seen && !veiled(f.id, o.id)).map((o): PlayerState => ({
        id: o.id, x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: o.pitch, health: o.health, swings: o.swings ?? 0, step: o.swingStep, guard: o.guard, rod: o.rod, casts: o.casts ?? 0,
        spell: spellIndex(o.spell), hurts: o.hurts ?? 0, deck: o.deck, act: o.act, acts: o.acts, actMs: o.actMs,
        flags: (o.alive ? P.alive : 0) | (o.grounded ? P.grounded : 0) | (o.dodging ? P.dodging : 0) | (o.away ? P.away : 0) | (o.heavy ? P.heavy : 0) | (o.gliding ? P.gliding : 0),
      }))]);
    }
  }

  /* ---------- what the others do ---------- */

  function turnTo(f: Friend, k: keyof typeof TURNS_MS, on: boolean, now: number, first = false) {
    if (on === f[k] || (!first && now - (f.turned[k] ?? -Infinity) < TURNS_MS[k])) return;
    f[k] = on;
    f.turned[k] = now;
  }
  function hearPlayer(f: Friend, p: PlayerState, time: number, now: number) {
    if (!f.seen) {
      f.seen = true;
      if (f.coming && !led) said('join', f);
      Object.assign(f, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch });
      publish();
    }
    // The friend's clock as heard here: the quickest packet of late says how the two stand, and it drifts back slowly. When
    // the link itself has slowed it follows in two or three seconds; till then the friend is asked for later than has come.
    const late = now - time;
    f.ahead = late - f.ahead > SLOWER_MS ? f.ahead + (late - f.ahead) * 0.03 : Math.min(f.ahead + 0.05, late);
    const before = f.track.at(-1);
    if (before) {
      const need = Math.min(now - f.ahead - before.at, MOST_BEHIND_MS);
      f.behind += need > f.behind ? (need - f.behind) * 0.1 : (BEHIND_MS - f.behind) * 0.01;
    }
    f.track.push({ at: time, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, deck: p.deck ?? null, act: p.act ?? 0, acts: p.acts ?? 0, actMs: p.actMs ?? 0 });
    if (f.track.length > 24) f.track.shift();
    const first = f.swings === null;
    for (const k of ['alive', 'gliding', 'away'] as const) turnTo(f, k, !!(p.flags & P[k]), now, first);
    f.grounded = !!(p.flags & P.grounded);
    f.dodging = !!(p.flags & P.dodging);
    f.health = p.health;
    f.guard = p.guard;
    f.rod = p.rod ?? 0;
    if (first) { f.swings = p.swings; f.casts = p.casts; f.hurts = p.hurts; f.spell = SPELLS[p.spell] ?? null; }
    const lights = (r: number) => !hides(f.id) && mayFlash(f, r); // one who is not drawn takes no light from anybody
    if (p.swings !== f.swings && now - f.swingAt >= DEEDS_MS) { f.swings = p.swings; f.swingAt = now; f.swingStep = p.step; f.heavy = !!(p.flags & P.heavy); }
    if (p.casts !== f.casts && now - f.castAt >= DEEDS_MS) {
      f.casts = p.casts; f.castAt = now; f.spell = SPELLS[p.spell] ?? null;
      if (lights(f.beast ? HEART_M : HAND_M)) f.litAt = now;
    }
    if (p.hurts !== f.hurts && now - f.hurtAt >= HURTS_MS) { f.hurts = p.hurts; f.hurtAt = now; if (f.beast && lights(HEART_M)) f.whiteAt = now; }
    // The fire of one who is a dragon goes on while they say so, and is lit anew only where there is room for its light.
    if (f.beast === 'dragon' && !f.heavy && now - f.swingAt < BREATH_MS && (now - f.fireAt < BREATH_MS || lights(FIRE_M))) f.fireAt = f.swingAt;
  }

  /** Put each friend where they were `behind` ms ago, between the two packets either side. */
  function glide(now: number) {
    for (const f of friends) {
      const tr = f.track;
      if (!tr.length) continue;
      const t = now - f.ahead - f.behind, fade = Math.exp(-(now - glidedAt) / SLIP_MS);
      while (tr.length > 2 && tr[1].at <= t) tr.shift();
      const [a, b = a] = tr;
      const span = b.at - a.at;
      if (span <= 0 || t <= a.at) { place(f, a, a, 0, fade); continue; }
      // One step off her deck, or onto it, is no way between two places: they are on it until they are off it.
      if (!a.deck !== !b.deck || a.deck?.on !== b.deck?.on || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > JUMP_M) { const at = t < b.at ? a : b; place(f, at, at, 0, fade); continue; }
      place(f, a, b, Math.min(t - a.at, span + AHEAD_MS) / span, fade);
    }
    glidedAt = now;
  }
  function place(f: Friend, a: Moment, b: Moment, k: number, fade: number) {
    const ship = b.deck ? deckOf(a.deck) : null, was = { x: f.x, y: f.y, z: f.z }, p = ship ? a.deck! : a, q = ship ? b.deck! : b, turn = Math.min(k, 1);
    const x = p.x + (q.x - p.x) * k, y = p.y + (q.y - p.y) * k, z = p.z + (q.z - p.z) * k, yaw = wrap(p.yaw + wrap(q.yaw - p.yaw) * turn);
    const changed = !!f.deck !== !!ship;
    if (!ship && !changed && Math.hypot(x - f.x, y - f.y, z - f.z) > JUMP_M) {
      const now = performance.now();
      if (now - f.jumpedAt[0] < JUMPS_MS) return;
      f.jumpedAt = [f.jumpedAt[1], now];
    }
    f.pitch = a.pitch + (b.pitch - a.pitch) * turn;
    // A move goes on from packet to packet as fast as theirs did, held where it was held; a new one starts when it did, between the two.
    const gone = (b.at - a.at) * k, begun = b.at - a.at - b.actMs;
    if (a.acts === b.acts) { f.act = b.act; f.actMs = b.act ? a.actMs + (b.actMs - a.actMs) * k : 0; f.acts = b.acts; }
    else if (gone >= begun) { f.act = b.act; f.acts = b.acts; f.actMs = b.act ? Math.max(0, gone - begun) : 0; }
    else { f.act = a.act; f.acts = a.acts; f.actMs = a.act ? a.actMs + gone : 0; }
    if (ship) {
      // Aboard, their place in the world is hers and theirs together: what is drawn takes it from `deck` once she has moved.
      f.deck = Object.assign(f.deck ?? { x: 0, y: 0, z: 0, yaw: 0 }, { x, y, z, yaw, on: a.deck!.on });
      ship.onShip(f.deck, _at);
      f.x = _at.x; f.y = _at.y + EYE_OVER_SOLES_M; f.z = _at.z;
      f.yaw = wrap(yaw + ship.hull().yaw);
      f.slip.x = f.slip.y = f.slip.z = 0;
      return;
    }
    f.deck = null;
    f.x = x; f.y = y; f.z = z; f.yaw = yaw;
    // She is drawn a moment ahead of where her passenger was told to have stepped off: that moment is walked, not jumped.
    const { slip } = f;
    if (changed) {
      const d = { x: was.x - x, y: was.y - y, z: was.z - z };
      Object.assign(slip, Math.hypot(d.x, d.y, d.z) < JUMP_M ? d : { x: 0, y: 0, z: 0 });
    } else { slip.x *= fade; slip.y *= fade; slip.z *= fade; }
    f.x += slip.x; f.y += slip.y; f.z += slip.z;
    hold(f); // run on past the last packet, they may be past what a packet can say
  }

  function hearFast(from: PlayerId, buf: ArrayBuffer) {
    if (isVesselPacket(buf)) { vessels.hear(from, buf, performance.now()); return; }
    const l = links.get(from);
    const s = decodeState(buf);
    if (!l || !s || !newer(s.seq, l.seq)) return;
    l.seq = s.seq;
    const now = performance.now();
    if (host) {
      const f = friend(from);
      if (!f || !s.players[0]) return;
      hearPlayer(f, s.players[0], s.time, now);
      mobs.onState(from, s.mobs);
      return;
    }
    for (const p of s.players) { const f = friend(p.id); if (f) hearPlayer(f, p, s.time, now); }
    mobs.leaderClock(s.world);
    dragonFeed.pose = s.boss && { ...s.boss, heardAt: now }; // none once its fight is over, or the next one would begin where and how this one ended
    mobs.onState(0, s.mobs);
  }

  /** Whoever runs monsters must know at once: handed back to a page that has stopped, they would stand still for as long as it does. */
  const wentAway = (from: PlayerId, { v }: Heard<'away'>) => { const f = friend(from); if (!f?.seen || typeof v !== 'boolean') return; turnTo(f, 'away', v, performance.now()); f.goes = v && !f.away; };

  /** Another player of this world, as they are named here. */
  const isCard = (p: unknown): p is { id: PlayerId } => isObject(p) && isInt(p.id) && p.id !== id && p.id >= 0 && p.id < 256;

  function emoted(fid: unknown, k: unknown): k is string {
    const f = friend(fid);
    const now = performance.now();
    if (!f || !isWord(k) || (led?.signs && !led.signs.includes(k)) || now - f.emoteAt < EMOTE_GAP_MS * 0.7) return false;
    f.emoteAt = now;
    f.emote = { kind: k, at: now };
    said('emote', f);
    return true;
  }

  const mayPoint = (f: Friend) => {
    const now = performance.now();
    if (now - f.pointAt < EMOTE_GAP_MS * 0.7) return false;
    f.pointAt = now;
    return true;
  };

  const forHost: Handlers = {
    // A friend's world is up and they are in it.
    here(from) {
      const f = friend(from);
      if (!f || f.here) return;
      f.here = true;
      // Everyone says again what stands and is worn; whoever has it already makes nothing new of it.
      party.again();
      for (const o of friends) if (o !== f && o.here) send(o.id, { t: 'again' });
      lastLook = '';
      for (const o of friends) if (o !== f && o.look && !veiled(from, o.id)) send(from, { t: 'look', ...o.look, i: o.id });
      said('join', f);
    },
    away: wentAway,
    look(from, msg) { dress(friend(from), msg); },
    emote(from, { k }) { if (emoted(from, k)) for (const o of friends) if (o.id !== from && !veiled(o.id, from)) send(o.id, { t: 'emote', i: from, k }); },
    ping(from, { p }) {
      const f = friend(from);
      if (!f || !isPlace(p) || !mayPoint(f)) return;
      if (mayShow(f)) said('ping', { ...f, at: p });
      for (const o of friends) if (o !== f && !veiled(o.id, from) && (!led || Math.hypot(o.x - f.x, o.z - f.z) < POINTS_TO_M)) send(o.id, { t: 'ping', i: from, p });
    },
    about(from, { i, y }) {
      const by = friend(from);
      if (led && by && (y === 'builds' || y === 'allBuilds' || y === 'link' || y === 'end')) { led.about?.(from, 0, y); return; }
      if (led && by && y === 'back' && isInt(i)) { led.about?.(from, i, y); return; }
      if (!led || !by || !isInt(i) || i === from || !friend(i) || (y !== 'hide' && y !== 'show' && y !== 'report' && y !== 'out')) return;
      led.about?.(from, i, y);
      if (y === 'hide') veil(i, by);
      else if (y === 'show') { const v = veils.get(i)?.get(from); if (v) v.ends = true; }
    },
    bye(from, { r }) { putOut(from, r === 'page' ? 'page' : true); },
  };
  const forGuest: Handlers = {
    away: wentAway,
    // Somebody hidden before is here again. Said back, for the server to keep this player from them too.
    about(from, { i, y, n, c }) { if (y === 'copies') { led?.copied?.(copiesOf(c)); return; } if (y === 'link' && typeof n === 'string') { led?.renamed?.(n); return; } if (!isInt(i) || y !== 'hide') return; if (!hides(i)) send(0, { t: 'about', i, y }); hidden.add(i); party.left(i); publish(); },
    join(from, { f }) { if (isCard(f) && f.id > 0 && !friend(f.id)) { friends.push(Object.assign(newFriend(f), { coming: true })); publish(); } },
    left(from, { i, l, p }) { drop(i, l === true ? 'lost' : p === true ? 'page' : 'left'); },
    look(from, msg) { dress(friend(msg.i), msg); },
    again() { party.again(); },
    emote(from, { i, k }) { if (!hides(i)) emoted(i, k); },
    ping(from, { i, p }) { const f = friend(i); if (f && !hides(i) && isPlace(p) && mayShow(f)) said('ping', { ...f, at: p }); },
    // Known here only by name: the dragon's code may not have loaded, and it checks the name when it takes the move up.
    dragon(from, { m, a, w }) { if (isWord(m) && isPlace(a) && typeof w === 'number' && w >= 0 && w < 5000 && dragonFeed.moves.length < 8) dragonFeed.moves.push({ m, a, w, at: performance.now() }); },
    door(from, { c }) { moved(c); },
    bye(from, { r, c }) { ended(r === 'removed' || r === 'spent' || r === 'used' || r === 'idle' || r === 'back' || r === 'gone' || r === 'elsewhere' ? r : 'closed', c); },
  };

  function hear(from: PlayerId, msg: { t: string }) {
    if (over || ((msg.t === 'fx' || msg.t === 'pack') && !host && hidden.has((msg as { i?: number }).i ?? -1))) return;
    if (!dispatch(host ? forHost : forGuest, from, msg) && !world.on(from, msg) && !party.on(from, msg)) mobs.on(from, msg);
  }

  /** End the line of one who goes for good. */
  function putOut(fid: PlayerId, how: Friend['gone'] = true) { const f = friend(fid); if (f) f.gone = how; links.get(fid)?.link.close(); }

  function drop(fid: unknown, how: Gone = 'left') {
    const i = friends.findIndex((f) => f.id === fid);
    if (i < 0) return;
    const [f] = friends.splice(i, 1);
    mobs.left(f.id);
    party.left(f.id);
    publish();
    if ((host ? f.here : f.seen) && !led) said(how, f); // of one who never got in there is nothing to tell; strangers come and go all day, anywhere in the world
    hidden.delete(f.id); // the number may be somebody else's one day
    veils.delete(f.id);
    for (const all of veils.values()) all.delete(f.id);
  }

  function attach(fid: PlayerId, link: Link) {
    links.set(fid, { link, seq: null });
    const most = led ? MAX_FROM_STRANGERS : WORDS_PER_S, past = allowance(most, () => !!link.mends);
    link.onMessage = (msg) => {
      const more = host ? past() : 0;
      if (more > 0) { if (more > most * 3) putOut(fid); return; }
      try { hear(fid, msg); } catch (err) { console.warn('coop: a message from a friend failed', msg.t, err); }
    };
    link.onFast = (buf) => { try { hearFast(fid, buf); } catch (err) { console.warn('coop: a packet from a friend failed', err); } };
  }

  if (host) { setNetRole('host'); publish(); }

  return {
    friends,
    world,
    mobs,
    /**
     * A friend's browser joins the host's: they are given an id, and everyone is told. `welcome(id)` sends them the world,
     * after which every change to it follows.
     */
    let(link: Link, { name, colour, a }: Omit<Named, 'id'>, welcome: (w: Pick<Messages['welcome'], 'id' | 'colour' | 'players' | 'state'>) => void) {
      do lastId = (lastId % 255) + 1; while (links.has(lastId));
      const fid = lastId;
      const taken = new Set([...(bodiless ? [] : [card.colour]), ...friends.map((f) => f.colour)]);
      if (!isColour(colour) || (taken.has(colour) && taken.size < COLOURS.length)) colour = COLOURS.findIndex((c, i) => !taken.has(i));
      const f = newFriend({ id: fid, name, colour, a });
      attach(fid, link);
      link.onClose = () => {
        links.delete(fid);
        const how = link.spent ? 'spent' : f.gone === 'page' ? 'page' : f.gone ? 'left' : 'lost';
        if (f.gone !== true) went(f);
        drop(fid, how);
        for (const o of friends) send(o.id, { t: 'left', i: fid, ...(!f.gone && { l: true }), ...(how === 'page' && { p: true }) });
      };
      welcome({ id: fid, colour, players: [...(bodiless ? [] : [{ id: 0, ...card }]), ...friends.map(named)], state: world.now() });
      for (const o of friends) send(o.id, { t: 'join', f: named(f) });
      friends.push(f);
      publish();
      return f;
    },
    /** A guest's side of that: its id, the players already here, and the way to the host. */
    enter(link: Link, { id: mine, players, state }: { id: PlayerId; players: unknown; state: unknown }) {
      id = mine;
      world.as(() => id);
      for (const p of Array.isArray(players) ? players.slice(0, MOST_SEATS) : []) if (isCard(p)) friends.push(newFriend(p));
      setFriends(friends, id); // the state below may name this player
      setNetRole('guest', (n, a) => { send(0, { t: 'act', n, a, ...stands() }); return true; }, led ? LED_ACTS : null);
      world.hear(state);
      publish();
      attach(0, link); // last: what changed since that state was taken is waiting in the link
    },
    /** The guest's world stands and they have started: the others may see them. */
    here() { send(0, { t: 'here' }); lastLook = ''; look(); this.shown = true; },
    /** @internal whether this browser sends where it is: a guest only once it is in the world */
    shown: host,
    link: (fid: PlayerId) => links.get(fid)?.link ?? null,
    putOut,
    /** Whose line is broken, and being mended. */
    mending: () => [...links].filter(([, { link }]) => link.mending).map(([fid]) => fid),

    /** Once a frame, and once a second from a timer while the page is hidden and draws none. */
    tick(now = performance.now()) {
      if (over) return;
      glide(now);
      carry.tick();
      vessels.tick(now);
      if (!this.shown) return;
      duel.tick(now);
      lift.tick();
      party.tick(now, (now - tickedAt) / 1000);
      tickedAt = now;
      mobs.flush();
      if (now - settledAt >= SETTLE_MS) { settledAt = now; mobs.settle(); look(); }
      if (now - rolledAt >= ROLL_MS) { rolledAt = now; unveil(now); mobs.roll(); for (const f of friends) { if (f.asked) dress(f, f.asked); if (f.goes) { turnTo(f, 'away', true, now); f.goes = !f.away; } } }
      if (now - sentAt >= SEND_MS - 4) { sentAt = now; broadcast(now); }
    },
    /** The page went out of sight or came back. A hidden page runs no mobs, so they go to whoever is near. */
    away(v: boolean) {
      if (self.away === v) return;
      setAway(self.away = v);
      if (!this.shown) return;
      if (v) mobs.settle();
      if (host) for (const f of friends) send(f.id, { t: 'away', v }); else if (!led) send(0, { t: 'away', v });
      if (v) broadcast(performance.now());
    },
    /** What this player does about another, in a world open to strangers. */
    about(i: PlayerId, y: Messages['about']['y']) {
      send(0, { t: 'about', i, y });
      if (y !== 'hide' && y !== 'show' && y !== 'report') return;
      if (y === 'show') hidden.delete(i); else { hidden.add(i); party.left(i); }
      publish();
    },
    emote(k: string) {
      if (host) for (const f of friends) send(f.id, { t: 'emote', i: 0, k }); else send(0, { t: 'emote', k });
    },
    ping(p: Triple) {
      if (host) for (const f of friends) send(f.id, { t: 'ping', i: 0, p }); else send(0, { t: 'ping', p });
    },
    /** The host's: its door has a new code, for whoever is in to come back by. */
    moves(code: string) { for (const { link } of links.values()) link.send({ t: 'door', c: code }); },
    duel,
    /** End it for this browser. `why` is what the others are told, and `code` the door they may wait at; a guest's is 'lost' or 'closed' when its host is gone. */
    stop(why = 'closed', code?: string) {
      if (over) return;
      // One who goes by choice still has what they last did heard. However else it ends, the line is dead already.
      const cut = !host && !!links.get(0)?.link.mending;
      if (!host) world.giveBack((why === 'left' || why === 'page' || why === 'removed' || why === 'elsewhere') && !cut ? DEAD_LINE_MS : 0);
      for (const { link } of links.values()) { link.onClose = null; link.send({ t: 'bye', r: why, ...(code && { c: code }) }); }
      over = true;
      const open = [...links.values()];
      const close = () => { for (const { link } of open) link.close(); };
      // The word gets out first. By a line that mends itself in that time all that was just given back would, too.
      if (cut) close(); else setTimeout(close, 200);
      mobs.stop();
      party.stop();
      duel.stop();
      lift.stop();
      carry.stop();
      world.stop();
      net.dragonMove = null;
      dragonFeed.reset();
      friends.length = 0;
      setFriends([], 0);
      setAway(false);
      if (host) setNetRole('solo');
      changed(friends, hidden);
    },
  };
}
