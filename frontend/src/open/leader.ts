// leader.ts: a world that leads itself, open to whoever comes. It is the game's own host (net/play.ts) with nobody at its screen:
// the same store, the same checks of what a friend's page says, the same night. A server runs it (cloud/world.ts) and has the last
// word on all that players share: who is here, the land and what is built on it, the monsters and what kills them, the clock.
// What a player owns stays their own page's to keep, and none of it can be handed to anybody here.
//
// The game keeps its state in modules, one game a page. scripts/cloud/bundle.mjs wraps this file and all it imports in one
// function, so that each call of it is a page of its own: two worlds may live in one of a server's processes.
import { liveBlocks, liveChests, buildSaveData } from '../game/saveSchema.ts';
import { clockStep, gameTimeForTimeOfDay, HALF_CYCLE_UNITS, isDayAtUnit } from '../game/dayNight.ts';
import { tickWorldClock } from '../game/worldClock.ts';
import { relightHearth, RELIT_NOTICE } from '../night/hearthFlame.ts';
import { toldBlow } from '../night/might.ts';
import { isHostile } from '../combat/targeting.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { retireMob } from '../game/retireMob.ts';
import type { Flat } from '../types/place.ts';
import { startSiegeDirector } from '../night/siegeRun.ts';
import { worldPart } from '../net/guestSave.ts';
import { makeLink, type Link, type Pipe } from '../net/link.ts';
import { cleanName, COLOURS } from '../net/names.ts';
import { isInt, isObject, SPEAKS, type Card, type CellEntry, type Message, type PlayerId } from '../net/messages.ts';
import { createPlay, EYE_OVER_SOLES_M, listsTold, MOST_SEATS, type Friend } from '../net/play.ts';
import { leadWithNoBody } from '../net/players.ts';
import { net, onAct } from '../net/role.ts';
import { gameMark } from '../net/sameGame.ts';
import { EMOTE_KINDS } from '../net/ui/emotes.ts';
import { LED_ACTS } from '../net/shared.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Chest } from '../store/gameState.ts';
import { seedClimate, surfaceBlockAt } from '../world/climate.ts';
import { CARVED, SPRINGS } from '../world/worldSeed.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { mintWorldSeed } from '../world/worldMint.ts';
import { byTheFire, makeBody, newManners, type Manners, type AgentBody, type Deeds, type Order } from './body.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { makeLand } from './land.ts';
import { makeRules, type Book, type Placed } from './rules.ts';
import { NOTE } from '../powers/notes.ts';
import { shrink } from './aloft.ts';
import { makeShows } from './shows.ts';
import { runWild } from './wild.ts';

export { makeLink, mintWorldSeed };
export type { Card, Link, Order, Pipe };

/** A world as it is kept. `cells`: [key, block, whose hand]. */
export interface Kept {
  seed: number;
  cells: Placed[];
  chests: [key: string, chest: Chest, whose: string][];
  /** Whose agents they were, by their keys. */
  owners?: [key: string, home: string][];
  gameTime: number;
  nightCount: number;
  hearthFlame: number;
  /** Nights in a row that the fire lived through. */
  held?: number;
  /** The last night in which it went out: that one was not held, whoever lit it again. */
  fireOutOn?: number;
  /** What the rules know besides (rules.ts). */
  book?: Book;
  /** Whose builds each does not want to see. */
  unseen?: [by: string, of: string[]][];
  /** Whom each does not want to see. */
  hides?: [by: string, of: string[]][];
}
/** Who comes in: `key` is theirs alone and told to nobody. `played`: how long they have played here before, ms; `home`: a mark of the household they
 *  come from, '' for a program. */
export interface Comer { key: string; played?: number; home?: string; card: Card; agent?: boolean; /** Of an agent: the mark of its owner's home, `~` before it. */ owner?: string; /** Who keeps the site: their hand takes down what anybody built. */ keeper?: boolean; /** What an agent did before. */ deeds?: Deeds; at?: { x: number; y: number; z: number } | null; /** The name of this world, by which they may ask for it again. */ world?: string; /** They started this village: the hours of its copies, and how many blocks stood. */ copies?: [at: number, blocks: number][] }
/** Of whoever started a village: `of` goes and stays away; a new link; back to the copy of the hour `n`; all of it goes. */
export interface Wish { by: string; y: 'out' | 'link' | 'back' | 'end'; of?: string; n?: number }
/** One wish in so long, ms: each costs the villages' day. */
const WISH_MS = 2500;
interface Here extends Comer { f: Friend; link: Link; body?: AgentBody; /** Whom they reported on this visit. */ told: Set<string>; /** They were told that not all they build here is theirs. */ warned?: boolean; /** What the keeper strikes at, and when. */ struck?: { k: string; at: number[] }; /** Whose builds are still to go from their page or to come back. */ turns: Set<string>; /** They were told goodbye, and hear no more. */ gone?: true }

/** Of the MOST_SEATS, the most that agents may take: there is always room for people. */
export const AGENT_SEATS = 6;
/** No block is put down nearer than this to another player, metres; an agent builds and digs not nearer than this to a person, whatever they show: a sign asks for company, and
 *  not for walls round them. */
const ROOM_M = 2.5, AGENT_ROOM_M = 8;
/** The nights go round and not up: after so many it is the first again, past noon, when the last has long been paid. A world stands for months, and whoever
 *  steps in is to have a night they can keep. */
const NIGHTS = 12;
/** The keeper's third blow at one block that somebody built, within so many ms, takes all that hand built this near to it, metres. The two before are refused as
 *  anybody's are: a pick that slips ruins no house. */
const KEEPER_M = 4, KEEPER_MS = 10_000;
/** The block nearest to a player, and no farther than this, is the one they mean, metres. */
const THESE_M = 8;
/** What a player does not want to see goes and comes again so many times at once, and then once in so many ms: it is thousands of cells for a word. */
const TURNS = 8, TURN_MS = 12_000;
/** The most cells in one word (net/worldSync.ts). */
const A_WORD = 600;
/** Of whom one player wants to see no build, at most; and of whom all players together, the oldest wish forgotten first. */
const UNSEEN_EACH = 200, UNSEEN = 5000;
/** At dawn the hostile ones this near to somebody run, metres, for so long, ms; one farther than that from everybody is gone. */
const ROUT_M = 45, ROUT_MS = 9000, OUT_OF_REACH_M = 40;
const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
/** What a stranger's page may say here. A friend's may do more: walk a monster, throw one about in the hand, answer for one. */
const HEARD = new Set(['here', 'look', 'emote', 'ping', 'bye', 'dig', 'stow', 'hit', 'holds', 'blows', 'bound', 'fx', 'act', 'about']);

/** `own`: friends' own village, where what one built all may change. */
export function openWorld(kept: Kept | null, seed: number, own = false) {
  const store = useGameStore, S = store.getState;
  const gameTime = kept?.gameTime ?? gameTimeForTimeOfDay(0.35);
  // Every world that was ever open had the warm springs, also those whose seeds were drawn before seeds said so.
  const worldSeed = kept ? (kept.seed >= CARVED && kept.seed < SPRINGS ? kept.seed + SPRINGS : kept.seed) : seed;
  seedClimate(worldSeed);
  const land = makeLand(worldSeed);
  const here = new Map<PlayerId, Here>();
  const keyOf = (id: PlayerId) => here.get(id)?.key ?? null;
  const rules = makeRules(kept?.cells ?? [], kept?.chests.map(([k, , whose]) => [k, whose]) ?? [], undefined, { book: kept?.book, owners: kept?.owners, grew: land.grew, ours: own });
  store.setState({
    worldSeed, gameTime, isDay: isDayAtUnit(gameTime), nightCount: kept?.nightCount ?? 0,
    worldBlocks: new Map(liveBlocks(kept?.cells.map(([k, v]) => [k, v]) ?? [])), chests: new Map(liveChests(kept?.chests.map(([k, c]) => [k, c]) ?? [])),
    hearthLit: true, hearthFlame: kept?.hearthFlame ?? 1, nightsHeld: kept?.held ?? 0, fireOutOn: kept?.fireOutOn ?? 0, gameStarted: true,
    // Where a page keeps the worker that cuts its ground, this world keeps its own.
    terrainWorker: { postMessage: (m: { type: string; payload: { cells: [number, number, number, number | null][] } }) => { if (m.type === 'friend_edits') land.heard(m.payload.cells); } } as unknown as Worker,
  });
  land.heard([...S().worldBlocks].map(([k, v]) => { const [x, y, z] = k.split('_').map(Number); return [x, y, z, v]; }));
  leadWithNoBody();
  /** Whether a block at `k` would stand in another player's way: nobody is walled in. */
  const besideAnother = (from: PlayerId, k: string) => {
    const c = cellKeyParts(k);
    return !!c && play.friends.some((f) => { const m = here.get(from)?.agent && !f.agent ? AGENT_ROOM_M : ROOM_M; return f.id !== from && f.seen && Math.hypot(c[0] + 0.5 - f.x, c[2] + 0.5 - f.z) < m && Math.abs(c[1] + 0.5 - f.y) < m + 1; });
  };
  /** A mission's own stone stands whoever strikes it: a page asks its missions (net/worldSync.ts), and none are run here. */
  const missionStone = (k: string) => { const c = cellKeyParts(k); return !!c && land.stone(...c); };
  /** Who was reported by whom, since `reported` was last asked. */
  let told: { by: string; of: string }[] = [];
  /** What whoever started this village asked for. */
  let wishes: Wish[] = [], wishedAt = -Infinity;
  const wish = (by: Here, w: Omit<Wish, 'by'>) => {
    const now = performance.now();
    if (!by.copies) return;
    if (now - wishedAt < WISH_MS) { by.link.send({ t: 'notice', k: 'coop.builds.wait', y: 'info' }); return; }
    wishedAt = now;
    wishes.push({ by: by.key, ...w });
  };
  /** Whom each does not want to see, by their keys: whoever goes out and comes in again has another number. An agent goes by its owner, whose next key is another agent. */
  const hides = new Map<string, Set<string>>(kept?.hides?.map(([by, of]) => [by, new Set(of)])), maskOf = (h: Here) => rules.handOf(h.key), maskAt = (k: string) => rules.handOf(rules.whose(k));
  const veil = (one: Here, other: Here) => { if (hides.get(one.key)?.has(maskOf(other))) { one.link.send({ t: 'about', i: other.f.id, y: 'hide' }); other.body?.shun(one.f.id, true); } };
  const manners = new Map<string, Manners>();
  /** Whose builds each does not want to see, by their keys or an agent's by its owner, whether those are here or not. The builds stand: that one page is told of the land without them. */
  const unseen = new Map<string, Set<string>>(kept?.unseen?.map(([by, of]) => [by, new Set(of)]));
  function unsee(h: Here, whose: Iterable<string>, on: boolean) {
    const mine = unseen.get(h.key) ?? new Set<string>();
    for (const key of whose) { if (key === h.key || !key || mine.has(key) === on || (on && mine.size >= UNSEEN_EACH)) continue; if (on) mine.add(key); else mine.delete(key); if (key[0] === '~' || rules.any(key)) h.turns.add(key); }
    unseen.delete(h.key);
    if (mine.size) unseen.set(h.key, mine);
    let all = [...unseen.values()].reduce((n, of) => n + of.size, 0);
    for (const [by, of] of unseen) if (all > UNSEEN) { all -= of.size; unseen.delete(by); } else break;
    turn(h);
  }
  /** What each has left of their turns, by their keys: going out and coming in again brings none back. */
  const left = new Map<string, { n: number; at: number }>();
  function mayTurn(key: string, now: number) {
    const was = left.get(key), n = Math.min(TURNS, (was?.n ?? TURNS) + (now - (was?.at ?? now)) / TURN_MS);
    if (n < 1) return false;
    left.delete(key);
    left.set(key, { n: n - 1, at: now });
    for (const [old, { at }] of left) if (now - at > TURNS * TURN_MS) left.delete(old); else break;
    return true;
  }
  /** What stands in the place of a block that is not to be seen: nothing. The land as it was made is that above the ground, and in it a wall of rock round
   *  whoever is in there. */
  const inItsPlace = (k: string) => { const [x, y, z] = cellKeyParts(k)!; return y > surfaceBlockAt(x, z).surfaceY ? null : 0; };
  function turn(h: Here, now = performance.now()) {
    if (!h.turns.size || !mayTurn(h.key, now)) return;
    const { worldBlocks, chests } = S(), c: CellEntry[] = [];
    for (const [k, v] of worldBlocks) if (v !== null && v > 0 && h.turns.has(maskAt(k))) c.push([k, v]);
    for (let i = 0; i < c.length; i += A_WORD) h.link.send(toEyes(h.key, { t: 'cells', c: c.slice(i, i + A_WORD), b: 0 }));
    for (const [k, r] of chests) if (h.turns.has(rules.handOf(rules.whoseChest(k)))) h.link.send(toEyes(h.key, { t: 'chest', k, r, b: 0 }));
    h.turns.clear();
  }
  /** `m` as it goes to `key`. */
  function toEyes(key: string, m: Message): Message {
    const not = unseen.get(key);
    if (!not) return m;
    if (m.t === 'cells' && m.c.some(([k, v]) => v !== null && v > 0 && not.has(maskAt(k)))) return { ...m, c: m.c.map(([k, v]): CellEntry => [k, v !== null && v > 0 && not.has(maskAt(k)) ? inItsPlace(k) : v]) };
    return m.t === 'chest' && m.r && not.has(rules.handOf(rules.whoseChest(m.k))) ? { ...m, r: null } : m;
  }
  /** The world as `key` is told it on coming in. */
  function sightOf(key: string) {
    const s = S(), not = unseen.get(key);
    return not ? { ...s, worldBlocks: new Map([...s.worldBlocks].flatMap(([k, v]): [string, number][] => (v === null || v <= 0 || !not.has(maskAt(k)) ? [[k, v]] : inItsPlace(k) === 0 ? [[k, 0]] : []))), chests: new Map([...s.chests].filter(([k]) => !not.has(rules.handOf(rules.whoseChest(k))))) } : s;
  }
  let day = S().isDay;
  const thrice = (h: Here, k: string) => { const now = performance.now(), at = h.struck?.k === k ? h.struck.at.filter((t) => now - t < KEEPER_MS) : []; h.struck = { k, at: [...at, now] }; return at.length >= 2; };
  const wild = runWild(land);
  /** Day breaks: what is left of the night runs from whoever is near it, and is gone once it is out of their sight. */
  const flees = new Map<Mob, Flat>();
  let fleesTill = 0;
  function rout(now: number) {
    const people = [...play.friends].filter((f) => f.seen && f.alive);
    for (const e of mobsQuery.entities) {
      const [p] = [...people, HEARTH_BRAZIER].sort((a, b) => flat(a, e.position) - flat(b, e.position)), d = flat(p, e.position);
      if (e.health > 0 && !e.dyingUntil && isHostile(e) && d < ROUT_M && (land.top(e.position.x, e.position.z) ?? 0) - e.position.y < 4) flees.set(e, { x: e.position.x + (d > 0.1 ? (e.position.x - p.x) / d : 1) * ROUT_M, z: e.position.z + (d > 0.1 ? (e.position.z - p.z) / d : 0) * ROUT_M });
    }
    fleesTill = now + ROUT_MS;
  }
  /** Each tick, for the siege's end and the Hearth's calm have a word on where they go too. */
  function flee(now: number) {
    const over = now > fleesTill;
    for (const [e, to] of flees) {
      if (!(e.health > 0) || e.dyingUntil) { flees.delete(e); continue; }
      if (over || flat(e.position, to) < 3 || !play.friends.some((f) => f.seen && flat(f, e.position) < OUT_OF_REACH_M)) { flees.delete(e); retireMob(e, now); } else Object.assign(e, { routed: true, isAggro: false, marchX: to.x, marchZ: to.z });
    }
  }
  const stopSiege = startSiegeDirector({ strangers: true }), shows = makeShows();
  onAct('night.relight', (_, by) => { if (Math.hypot(by.x - HEARTH_BRAZIER.x, by.z - HEARTH_BRAZIER.z) < 12 && relightHearth(store)) net.tell?.(RELIT_NOTICE, 'success'); });

  const play = createPlay({
    host: true, card: { name: [0, 0], colour: 0 }, changed() {},
    led: {
      blowOf: toldBlow,
      signs: EMOTE_KINDS,
      shows: (from, o, notes) => { const by = here.get(from)?.f; if (!by?.seen) return []; const seen = shows.pass(from, by, o, notes); for (const n of seen) if (n[0] === NOTE.small) shrink(n, by); return seen; },
      about: (from, of, y) => {
        const by = here.get(from), them = here.get(of);
        if (!by) return;
        const tellOf = (key: string) => { if (!by.told.has(key) && told.length < 100) { by.told.add(key); told.push({ by: by.key, of: key }); } };
        if (y === 'allBuilds') { unsee(by, [...unseen.get(by.key) ?? []], false); return; }
        if (y === 'builds') {
          if (!mayTurn(by.key, performance.now())) { by.link.send({ t: 'notice', k: 'coop.builds.wait', y: 'info' }); return; } // to look round is dear
          const not = unseen.get(by.key), hand = by.f.seen ? rules.nearest(by.f.x, by.f.y, by.f.z, THESE_M, (whose) => whose !== by.key && !not?.has(rules.handOf(whose))) : null;
          // The one builder and no neighbour of theirs. And the keeper's word would take down all that hand ever built: they say it of a player, by name.
          if (hand) { if (!by.keeper) tellOf(hand); unsee(by, [rules.handOf(hand)], true); }
          by.link.send({ t: 'notice', k: hand ? 'coop.builds.gone' : 'coop.builds.none', y: 'info' });
          return;
        }
        if (y === 'link' || y === 'back' || y === 'end') { wish(by, { y, n: of }); return; }
        if (!them) return;
        if (y === 'out') { if (by !== them) wish(by, { y, of: them.key }); return; }
        if (y === 'report') { tellOf(them.key); return; }
        const mask = maskOf(them), all = [...here.values()].filter((h) => maskOf(h) === mask);
        if (y === 'show' || !hides.get(by.key)?.has(mask)) unsee(by, [mask], y === 'hide'); // a page says it again of whoever comes back
        const mine = hides.get(by.key) ?? new Set<string>();
        if (y === 'show') mine.delete(mask); else if (mine.size < 200) mine.add(mask);
        hides.delete(by.key); // who hid somebody last stands last
        if (mine.size) hides.set(by.key, mine);
        let names = [...hides.values()].reduce((sum, of) => sum + of.size, 0);
        for (const [k, of] of hides) if (hides.size > 2000 || names > UNSEEN) { names -= of.size; hides.delete(k); } else break;
        for (const h of all) { h.body?.shun(from, y === 'hide'); if (h !== them && y === 'hide') by.link.send({ t: 'about', i: h.f.id, y }); }
      },
      hands: {
        dig: (from, k, v, was) => { const key = keyOf(from), h = here.get(from); if (h?.keeper && v === 0 && ![h.key, ''].includes(rules.whose(k)) && thrice(h, k)) return true; return !!key && rules.mayDig(key, k, v, was) && !(v !== null && (v > 0 || h?.agent) && besideAnother(from, k)) && !missionStone(k); },
        open: (from, k) => { const key = keyOf(from); return !!key && rules.mayOpen(key, k); },
        dug: (from, cells) => {
          const h = here.get(from);
          if (!h) return;
          const all = h.keeper ? cells.flatMap(([k, v]) => (v === 0 && ![h.key, ''].includes(rules.whose(k)) ? rules.round(k, KEEPER_M).filter((o) => !cells.some(([own]) => own === o)) : [])) : [];
          rules.dug(h.key, cells);
          if (all.length) { rules.dug(h.key, all.map((k) => [k, null])); play.world.unmake(all); }
          if (!h.warned && cells.some(([k, v]) => v !== null && v > 0 && rules.loose(h.key, k))) { h.warned = true; h.link.send({ t: 'notice', k: 'coop.notKept', y: 'warn' }); }
        },
      },
    },
  });

  const veiled = (h: Here) => { for (const o of here.values()) if (o !== h) { veil(o, h); veil(h, o); } };
  function enter(link: Link, who: Comer) {
    for (const [id, h] of here) if (h.key === who.key) { h.link.close(); here.delete(id); } // back, by another door
    rules.came(who.key, who.played, who.agent ? '' : who.home, who.agent ? who.owner ?? `~${who.key}` : undefined);
    const card = { name: cleanName(who.card.name), colour: isInt(who.card.colour) && COLOURS[who.card.colour] ? who.card.colour : 0, ...(who.agent && { a: true as const }) };
    const at = who.at && rules.mayStand(who.key, who.at.x, who.at.y - EYE_OVER_SOLES_M, who.at.z) ? who.at : null;
    const to = at ?? { ...byTheFire(land), y: HEARTH_Y + 2 };
    const f = play.let(narrowed(link, (m) => toEyes(who.key, m)), card, (w) => {
      if (!who.agent) link.send({ t: 'welcome', v: SPEAKS, ...w, world: worldPart(buildSaveData(sightOf(who.key), { position: to })), at: to, slot: 'open', level: 1, led: true, ...(who.world && { name: who.world }), ...(rules.stands(who.key) > 0 && { mine: rules.stands(who.key) }), ...(unseen.has(who.key) && { less: true }), ...(who.copies && { copies: who.copies }) });
    });
    const h: Here & { to: typeof to } = { ...who, f, link, to, told: new Set(), turns: new Set() };
    here.set(f.id, h);
    if (!who.agent) veiled(h);
    const leave = link.onClose;
    link.onClose = () => { here.delete(f.id); if (![...here.values()].some((o) => o.key === who.key)) rules.left(who.key); shows.left(f.id); for (const o of here.values()) o.body?.shun(f.id, false); leave?.(); };
    return h;
  }

  /** Looking for a way is dear: one of the bodies may, each tick. */
  let searches = 0, ticks = 0;
  let at = performance.now(), clockAt = at, chestsSaid = S().chests;
  return {
    /** The game this server holds: a page whose own differs would stand in other hills. */
    mark: () => gameMark(listsTold()),
    people: () => here.size,
    agents: () => [...here.values()].filter((h) => h.agent).length,
    monsters: wild.alive,
    size: () => S().worldBlocks.size,
    /** Why whoever says `hello` may not come in, or null. `key` is theirs when they were here before. */
    refuses(hello: unknown, key?: string): 'version' | 'full' | null {
      if (!isObject(hello) || hello.v !== SPEAKS || hello.g !== this.mark() || !isObject(hello.card)) return 'version';
      return this.room(key) ? null : 'full';
    },
    /** Whether there is a seat for one more, or for whoever `key` is again. Agents have fewer, so that people always find one. */
    room(key?: string, agent = false) {
      const others = [...here.values()].filter((h) => h.key !== key);
      return others.length < MOST_SEATS && (!agent || others.filter((h) => h.agent).length < AGENT_SEATS);
    },
    /** Let somebody in who was not refused. */
    join(link: Link, who: Comer) { enter(link, who); },
    /** A body for a program that was not refused, or the one it has. It plays under its own key's name in the rules, as a page does. */
    body(who: Comer): Pick<AgentBody, 'take' | 'look' | 'idle' | 'deeds'> {
      const has = [...here.values()].find((h) => h.key === who.key)?.body;
      if (has) return has;
      const by = who.owner ?? who.key, its = manners.get(by) ?? newManners();
      manners.delete(by);
      manners.set(by, its);
      for (const k of manners.keys()) if (manners.size > 500) manners.delete(k); else break;
      const body = makeBody({ manners: its, keyOf: (id) => keyOf(id) ?? String(id), deeds: who.deeds, land, friends: play.friends, blocks: play.world, whose: (k) => { const w = rules.whose(k); return !w ? '' : rules.handOf(w) === rules.handOf(who.key) ? 'mine' : 'another'; }, why: (k) => rules.why(who.key, k), loose: (k) => rules.loose(who.key, k), maySearch: () => searches > 0 && (searches -= 1) === 0 });
      const h = enter(body.link, { ...who, agent: true });
      h.body = body;
      body.enter(h.f.id, h.to);
      veiled(h);
      return body;
    },
    tick() {
      const now = performance.now(), dt = Math.min(0.25, (now - at) / 1000);
      at = now;
      tickWorldClock(now);
      if (now - clockAt >= 1000) { const step = clockStep(S(), (now - clockAt) / 1000); clockAt = now; S().setGameTime((t: number) => t + step); if (S().nightCount >= NIGHTS && S().isDay && S().gameTime % HALF_CYCLE_UNITS > HALF_CYCLE_UNITS / 2) store.setState({ nightCount: 0, fireOutOn: 0 }); }
      if (S().isDay !== day) { day = S().isDay; if (day) { store.setState({ nightsHeld: S().hearthFlame > 0 && S().fireOutOn !== S().nightCount ? S().nightsHeld + 1 : 0 }); rout(now); } }
      if (!day && !(S().hearthFlame > 0) && S().fireOutOn !== S().nightCount) store.setState({ fireOutOn: S().nightCount }); // on a page that leads, night/fireWatch.ts says it
      if (flees.size) flee(now);
      for (const h of here.values()) turn(h, now);
      wild.step(dt, now);
      searches = 1;
      const bodies = [...here.values()].filter((h) => h.body);
      for (const [i] of bodies.entries()) bodies[(i + ticks) % bodies.length].body!.tick(dt, now); // each in turn is first to look for a way
      ticks += 1;
      play.tick(now);
    },
    /** Where everybody stands, to find their place again. */
    places: () => [...here.values()].filter((h) => h.f.seen).map((h) => ({ key: h.key, x: h.f.x, y: h.f.y, z: h.f.z, looks: h.f.yaw + h.f.pitch })),
    /** The cells and chests changed since the last call, and the rest that is one of a kind. */
    changes() {
      play.world.settle();
      const bare = rules.tidy();
      if (bare.length) {
        // Told to nobody: a page that holds air there shows what one that comes in now is told, the land as it was made.
        const next = new Map(S().worldBlocks);
        for (const k of bare) next.delete(k);
        S().setWorldBlocks(next);
        land.heard(bare.map((k) => { const [x, y, z] = cellKeyParts(k)!; return [x, y, z, null]; }));
      }
      const { chests, gameTime, nightCount, hearthFlame, nightsHeld, fireOutOn, worldBlocks } = S(), was = chestsSaid;
      return {
        cells: rules.changed().map((k): Placed => [k, worldBlocks.get(k) ?? null, rules.whose(k)]),
        chests: chests === was ? [] : [...new Set([...was.keys(), ...chests.keys()])].filter((k) => was.get(k) !== chests.get(k)).map((k): [string, Chest | null, string] => [k, chests.get(k) ?? null, rules.whoseChest(k)]),
        state: { gameTime, nightCount, hearthFlame, held: nightsHeld, fireOutOn, book: rules.book(), ...Object.fromEntries(Object.entries({ unseen, hides }).map(([k, all]) => [k, [...all].map(([by, of]): [string, string[]] => [by, [...of]])])) as Pick<Kept, 'unseen' | 'hides'> },
      };
    },
    reported() { const all = told; told = []; return all; },
    wished() { const all = wishes; wishes = []; return all; },
    /** The village's new link, to all in it; and a line to one of them. */
    renamed(name: string) { for (const h of here.values()) if (!h.gone) h.link.send({ t: 'about', i: 0, y: 'link', n: name }); },
    copied(key: string, copies: [at: number, blocks: number][]) { for (const h of here.values()) if (h.key === key && !h.gone) h.link.send({ t: 'about', i: 0, y: 'copies', c: copies }); },
    say(key: string, line: string, tone: 'info' | 'warn' = 'info') { for (const h of here.values()) if (h.key === key) h.link.send({ t: 'notice', k: line, y: tone }); },
    /** What `changes` last answered is kept. */
    kept() { rules.kept(); chestsSaid = S().chests; },
    stowed: () => S().chests !== chestsSaid,
    /** Goodbye to everybody, who go on alone, and an end to what runs by itself. */
    stop(why: 'spent' | 'closed' | 'gone') { stopSiege(); play.stop(why); },
    remove(key: string, why: 'removed' | 'used' | 'idle' = 'removed') { for (const h of [...here.values()]) if (h.key === key) { if (h.body) { h.link.close(); continue; } h.gone = true; h.link.onMessage = null; /* nothing more they say counts */ h.link.send({ t: 'bye', r: why }); setTimeout(h.link.close, 200); } },
    /** All that `key` built or dug, or of it only the cells `among`, is as the land was made, and chests that stood there go with it. */
    raze(key: string, among?: ReadonlySet<string>) {
      const gone = rules.of(key).filter((k) => !among || among.has(k));
      rules.dug(key, gone.map((k) => [k, null]));
      play.world.unmake(gone);
    },
  };
}

/** `link` as this world hears it: what no stranger's page may say never reaches the game. And what goes to the page goes `toEyes` first. */
function narrowed(link: Link, toEyes: (m: Message) => Message): Link {
  const send: Link['send'] = (m) => link.send(toEyes(m));
  return new Proxy(link, {
    get: (on, k) => (k === 'send' ? send : Reflect.get(on, k, on)),
    set(on, k, fn) {
      if (k !== 'onMessage' || !fn) return Reflect.set(on, k, fn);
      on.onMessage = (m) => { if (HEARD.has(m.t) && (m.t !== 'act' || LED_ACTS.has(String((m as { n?: unknown }).n)))) fn(m); };
      return true;
    },
  });
}
