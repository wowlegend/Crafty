// mobSync.js — one crowd of mobs on every friend's screen.
//
// Each mob is run by one browser: the host's while the host is near it, else the nearest friend's. A browser holds the
// ground only round its own player, so nobody else could walk that mob, and a friend off on their own fights with no
// delay at all. The others draw it where its browser says it is (`remote: true`), and send it the blows they land.
//
// Friends' browsers talk only to the host's, which keeps a record of every mob it does not run (`known`) and passes each
// friend the ones near them. A record becomes a drawn mob when it is near this browser's player.
import { HARDEST, isAffix, isTrait } from '../game/traits.ts';
import { BALANCE, holdGreat } from '../game/greatOnes.ts';
import { isPlayerSource } from '../combat/damageSource.ts';
import { isHostile } from '../combat/targeting.ts';
import { ELITE_RANKS, isMighty } from '../game/eliteRank.ts';
import * as THREE from 'three';
import { alliesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { canBind, snareTakes } from '../game/allegiance.ts';
import { BEATEN_MS } from '../game/spare.ts';
import { DAMAGE_KINDS, GameMethods, type DamageKind, type DamageSource, type Judged } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { leavesHome, sentHome } from '../world/squadChoices.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import { ownChild } from '../game/heroes.ts';
import { worldNow } from '../game/worldClock.ts';
import { justCame } from '../game/justCame.ts';
import { damageArgsForAttack } from '../game/mobDamage.ts';
import { hops } from '../game/mobMoves.ts';
import { retireMob } from '../game/retireMob.js';
import { drawnOver, throwMob } from '../game/mobSlide.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { noticeCry, painVoice } from '../audio/voicePick.ts';
import { allowance } from './allowance.ts';
import { blowsIn, M } from './codec.ts';
import type { MobState } from './codec.ts';
import { dispatch, isInt, isNumber, isObject, isPlace } from './messages.ts';
import type { Handlers, Heard, Message, Messages, PackedMob, PlayerId } from './messages.ts';
import { me, type Player } from './players.ts';
import { leaderAhead, net, setLeaderAhead } from './role.ts';
import { isHazardKind, spawnHazard } from '../game/mobHazards.ts';
import { createHoldSync, type Held } from './holdSync.ts';
import { createTwins } from './twins.ts';

/** A mob is shown to a player within this, metres, and dropped past the second number: apart, so none flickers. */
export const SHOW_M = 96;
export const HIDE_M = 112;
/** The host runs a mob within this of them; one they already run stays theirs to the second number. */
export const LEAD_M = 56;
export const KEEP_M = 66;
/** Past the host's reach the nearest friend takes a mob within this of them. */
export const TAKE_M = 72;
/** A kill pays everyone fighting within this of it. */
export const SHARE_M = 40;
/** What a friend's browser may do to one mob in one blow, and how many blows a second: fire poured on a crowd of thirty, short of a
 *  flood. As many words again on what they hold (holdSync.ts). */
const MAX_BLOW = 5000;
const MAX_BLOWS_PER_S = 280;
/** What only ticks waits this long for more of the same before it is told. */
const TICKS_MS = 150;
/** What goes on in every frame, a stagger that a hole holds up, the pull itself, is told again this long after. */
const AGAIN_MS = 100;
/** To a server that leads the world, which counts every word, what is said of blows goes together, this often and so many at once. */
const TOGETHER_MS = 100, MOST_TOGETHER = 120;
const REACH_M = 90;
/** In a world of strangers nobody strikes from farther than this, and their blows together do no more in a second than so many of their light ones, eight seconds of
 *  which are saved up for one that takes a whole wave: a page may say what it likes of itself and of what it did. */
const STRANGER_M = 40, BLOWS_WORTH = 12, WORTH_S = 8;
/** The furthest a stranger binds a monster from: the snare's own reach (player/snare.ts), and what a slow line leaves them behind. */
const SNARED_M = 20;
/** The furthest a friend's blow throws a mob, metres. */
const MAX_THROW_M = 12;
/** How far from where it was last heard of a friend's monster may loose, throw or strike the ground. */
const LOOSED_M = 8;
const MAX_MOBS = 400;
/** The most living mobs one friend's browser may have brought: twice what the land round a player ever holds. */
const MAX_THEIRS = 120;
/** How far past its kind's own a mob of a friend's may be: a captain in the last ring of the land, and room to spare. */
const STRONGEST = { maxHealth: ['health', 8], damage: ['damage', 2], speed: ['speed', 3] } as const;

/** How far a snarl carries. */
const SNARL_M = 22;
/** A friend keeps a mob another friend is nearer to until they are this much nearer, so two side by side trade none. */
const HOLD_M = 12;

// A mob's record: what another browser needs to draw it, or to run it. A name not here never leaves this browser and is
// never taken from another, since what a mob may carry decides what it drops and pays. A mission marks its mobs with
// fields named quest... or mission....
type Facts = Record<string, unknown>;
type Check = (v: unknown) => boolean;
const isText: Check = (v) => typeof v === 'string' && v.length <= 64;
const isAlong: Check = (v) => typeof v === 'number' && Math.abs(v) < 1e6;
/** A line every browser has the words of, that names a guardian: no text of a friend's own is shown. */
const isLine: Check = (v) => typeof v === 'string' && /^(rematch|mission)\.[\w.]{1,40}$/.test(v);
const isFlag: Check = (v) => typeof v === 'boolean';
const isTime: Check = (v) => typeof v === 'number' && v >= 0 && v < 1e12;
const between = (lo: number, hi: number): Check => (v) => typeof v === 'number' && v >= lo && v <= hi;
const FACTS: { [K in keyof Mob]?: Check } = {
  trait: (v) => v === null || isTrait(v), affix: isAffix, passive: isFlag, starlit: isFlag, natural: isFlag, letGo: isFlag, calmed: isFlag, routed: isFlag, isStatic: isFlag, elite: (v) => typeof v === 'string' && Object.hasOwn(ELITE_RANKS, v), legMode: isText, baseType: isText,
  siegeRole: isText, holdKey: isText, siegeWave: between(0, 100), hunts: isFlag, marchX: isAlong, marchZ: isAlong,
  maxHealth: between(1, 60000), speed: between(0, 20), damage: between(0, 500),
  nameKey: isLine, great: isText, warden: isFlag, keeper: isFlag, again: between(0, 1000), crusted: isFlag, warnAt: isTime, beatenUntil: isTime, waveAt: isTime, waveX: isAlong, waveZ: isAlong, missionRung: isTime, cameAt: isTime,
};
/** The leader's directors write these on whichever copy they hold, so the leader's word on them goes to the mob's runner. Any other
 *  is its runner's to write. */
const LED: readonly string[] = ['siegeRole', 'siegeWave', 'hunts', 'holdKey', 'marchX', 'marchZ', 'routed', 'natural', 'letGo', 'crusted', 'warnAt', 'waveAt', 'waveX', 'waveZ', 'missionRung'] satisfies (keyof Mob)[];
const isLed = (k: string) => LED.includes(k);
const isRunners = (k: string) => !isLed(k);
/** What only the leader's own missions put on a mob: nobody else makes a guardian. */
const isGuardians = (k: string) => k.startsWith('mission') || k === 'keeper' || k === 'warden' || k === 'crusted' || k === 'again' || k === 'nameKey' || k === 'great' || k === 'isStatic';
/** Moments on the world's clock. Each browser's clock is its own, so these travel as the leader's. */
const TIMES = ['warnAt', 'waveAt', 'missionRung', 'beatenUntil', 'cameAt'] as const satisfies (keyof Mob)[];
const MARK = /^(quest|mission)[A-Za-z0-9]{0,24}$/;
const fact = (k: string, v: unknown) => (Object.hasOwn(FACTS, k) ? FACTS[k as keyof typeof FACTS]!(v) : MARK.test(k) && (isText(v) || isFlag(v) || isAlong(v)));
/** A mob's own fields, to read and write by the names above. */
const facts = (e: Mob) => e as unknown as Facts;
const ledFacts = (e: Mob): Facts => Object.fromEntries(Object.entries(e).filter(([k, v]) => isLed(k) && fact(k, v)));

const shift = (f: Facts, by: number) => {
  if (by) for (const k of TIMES) { const t = f[k]; if (typeof t === 'number' && t > 0) f[k] = t + by; }
  return f;
};

/** A mob's standing facts as plain JSON: what another browser needs to draw it, or to run it. */
export function packMob(e: Mob): PackedMob {
  const f: Facts = {};
  for (const [k, v] of Object.entries(e)) if (fact(k, v)) f[k] = v;
  if (!justCame(e.cameAt)) delete f.cameAt; // or it would be told again whenever the two clocks slip
  shift(f, leaderAhead());
  return { id: e.id, y: e.type, f };
}

const inRange = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

/** The entity a packed mob describes, or null for one no build here knows. */
export function unpackMob(m: PackedMob, x: number, y: number, z: number): Mob | null {
  if (!m || !isInt(m.id) || m.id <= 0 || !Object.hasOwn(MOB_TYPES, m.y)) return null;
  const e = mobEntity(m.y, m.id, new THREE.Vector3(x, y, z));
  applyFacts(e, m.f);
  e.health = e.maxHealth;
  return e;
}

/** Put the facts `f` on `e`, and take off those of `was`, its record before, that are no longer true; of `these` alone when given. */
function applyFacts(e: Mob, f: unknown, was: Facts | null = null, these: ((k: string) => boolean) | null = null) {
  const now = shift(isObject(f) ? { ...f } : {}, -leaderAhead());
  const own = facts(e);
  for (const [k, v] of Object.entries(was ?? {})) if (fact(k, v) && !Object.hasOwn(now, k) && these?.(k) !== false) delete own[k];
  for (const [k, v] of Object.entries(now).slice(0, 60)) if (fact(k, v) && these?.(k) !== false) own[k] = v;
}

/** That its second half began is its runner's to say (systems/secondAct.ts), and makes a guardian of nobody. */
const isTurn = (k: string, v: unknown) => k === 'missionAct2' && isFlag(v);
/** A friend's word on a mob as the leader takes it, `was` being its record before: it can neither make a guardian nor a mob
 *  stronger than any of its kind, or than it was when they were given it. */
function vetted({ id, y, f }: PackedMob, was: Facts | null): PackedMob {
  const kind = Object.hasOwn(MOB_TYPES, y) ? MOB_TYPES[y as keyof typeof MOB_TYPES] : null;
  const ok: Facts = isObject(f) ? { ...f } : {};
  for (const k of Object.keys(ok)) if (isGuardians(k) && was?.[k] === undefined && !isTurn(k, ok[k])) delete ok[k];
  for (const [k, [of, times]] of Object.entries(STRONGEST)) {
    const v = ok[k], had = was?.[k];
    if (!kind) delete ok[k]; // its chunk is still on its way here: it will be as strong as its kind
    else if (isNumber(v)) ok[k] = Math.min(v, Math.max(kind[of] * times, isNumber(had) ? had : 0));
  }
  if (isNumber(ok.beatenUntil)) ok.beatenUntil = Math.min(ok.beatenUntil, worldNow() + BEATEN_MS); // nothing hurts one that lies there
  return { id, y, f: ok };
}

/** Whose browser should run a mob at (x, z), where `owner` runs it now. Pure. */
export function nearestOwner(x: number, z: number, owner: PlayerId, players: readonly Pick<Player, 'id' | 'x' | 'z' | 'away'>[]): PlayerId {
  let best: PlayerId | null = null, bestD = Infinity;
  for (const p of players) {
    if (p.away) continue;
    const d = Math.hypot(p.x - x, p.z - z) - (p.id === owner && p.id !== 0 ? HOLD_M : 0);
    if (p.id === 0 && d <= (owner === 0 ? KEEP_M : LEAD_M)) return 0;
    if (d < bestD) { bestD = d; best = p.id; }
  }
  return best !== null && best !== 0 && bestD <= TAKE_M ? best : owner;
}

/** A mob another browser runs. */
interface Known extends MobState {
  owner: PlayerId;
  m: PackedMob;
  /** Its facts as JSON, to see that they changed. */
  text: string;
  /** When its last packet was heard, performance.now; 0 before the first. */
  at: number;
  /** When this browser last struck it. */
  blowAt: number;
  /** The leader's facts as its runner was last told them. */
  led: string | null;
  entity: Mob | null;
  /** What it holds of the elements, while it is not drawn here. */
  held?: Held | null;
  /** The stagger and the slow already told, so each is told once; and when it was last said to have turned on someone. */
  seenStagger?: number;
  seenSlow?: number;
  /** Which parry of theirs was told. */
  toldParry?: number;
  /** Where it was last thrown or drawn to with no blow, `on` when again and again; and when its runner was last told of such. */
  pull?: Flat & { on: boolean } | null;
  pulledAt?: number;
  roused?: number;
}
const isShove = (k: unknown): k is [number, number] => Array.isArray(k) && k.length === 2 && k.every(isNumber);
const isSlow = (l: unknown): l is [number, number] => isShove(l) && l[0] >= 0 && l[0] <= 1 && l[1] > 0 && l[1] < 20000;
/** A blow as it arrived, each part held to what one can be. */
const readHit = ({ id, d, y, o, q, a, k, g, s, w, l, h, n, p }: Heard<'hit'>): Messages['hit'] | null => (isInt(id) ? {
  id, d: isNumber(d) && d > 0 ? Math.min(d, MAX_BLOW) : 0, y: DAMAGE_KINDS.find((kind) => kind === y) ?? 'physical', o: o === true, q: q === true, a: a === true,
  k: isShove(k) ? k : null, g: isShove(g) ? g : null, s: isNumber(s) && s > 0 && s < 10000 ? s : 0, w: w === true, l: isSlow(l) ? l : null,
  h: typeof h === 'boolean' ? h : undefined, n: n === true || undefined, p: p === true || undefined,
} : null);

const orLeft = (v: unknown) => (isNumber(v) ? v : undefined);
/** A hazard as it arrived; what is missing or no number is left for the rules to fill in (game/mobHazards.ts spawnHazard). */
const readHazard = ({ k, p, r, w, d, o, f, l, i, h, b }: Heard<'hazard'>): Messages['hazard'] | null => (isHazardKind(k) && isPlace(p) && (f == null || isPlace(f)) ? {
  k, p, r: orLeft(r), w: orLeft(w), d: orLeft(d), o: isInt(o) ? o : null, f: f ?? null, l: orLeft(l), i: orLeft(i), h: orLeft(h), b: orLeft(b),
} : null);

/** Someone packets go to: `all` is the host, who is told of every mob wherever it is. */
type Peer = { id: PlayerId; all?: boolean } & Flat;

interface Deps {
  host: boolean;
  /** This browser's player. */
  self: () => PlayerId;
  /** To one player; a friend's browser hands the host whatever is not for it. */
  send: (to: PlayerId, msg: Message) => void;
  friends: () => Player[];
  /** Every player, this browser's first. */
  everyone: () => Player[];
  /** Whether what this player says may come late and all at once (net/allowance.ts). */
  mends: (id: PlayerId) => boolean;
  /** The world leads itself (src/open/): its server runs every mob, whoever is near, and no page makes, moves or takes one. */
  led?: boolean;
  /** There, how hard somebody's light blow is by what their page tells of them. */
  blowOf?: ((p: Pick<Player, 'level' | 'weapon' | 'plus'>) => number) | undefined;
}

export function createMobSync({ host, self, send, friends, everyone, mends, led = false, blowOf = () => 100 }: Deps) {
  const ownerFor: typeof nearestOwner = led ? () => 0 : nearestOwner;
  const known = new Map<number, Known>();
  /** What each peer has been shown: the facts' text sent, by mob. */
  const shown = new Map<PlayerId, Map<number, string>>();
  /** The mobs run here, repacked with each roll. */
  const texts = new Map<number, { m: PackedMob; text: string } & Point>();
  type Budgets = Map<PlayerId, ReturnType<typeof allowance>>;
  const budgets: Budgets = new Map(), told: Budgets = new Map();
  let rolled = 0;
  const twins = createTwins({ host, led, self, send, friends });
  /** Who first told the leader of a mob. */
  const brought = new Map<number, PlayerId>();
  /** The blows landed here and not told yet: those of one kind on one mob go as one. */
  interface Landed { e: Mob; d: number; y: DamageKind; own: boolean; seeps: boolean; due: number; how: Judged }
  const blows = new Map<string, Landed>();

  const together = led && !host, saved: Messages['blows']['a'] = [];
  let savedAt = -Infinity;
  /** What this player bound in a world a server leads, until it has said that it is theirs. */
  const bound = new Map<number, Mob>();
  /** What is said of blows: at once to a friend's browser, and with the rest of its moment to a server. */
  const tellBlow = (to: PlayerId, msg: Message) => { if (together && (msg.t === 'hit' || msg.t === 'holds')) saved.push(msg); else send(to, msg); };
  const tellSaved = (now: number) => { savedAt = now; while (saved.length) send(0, { t: 'blows', a: saved.splice(0, MOST_TOGETHER) }); };

  const at = ({ position: { x, y, z } }: Mob): Triple => [x, y, z];
  /** The village's four stand on every page by themselves. What else keeps its post, a lord's lamp, is told of as any monster is. */
  const isMine = (e: Mob | null): e is Mob => !!e && !e.remote && !e.isNPC;
  const mine = () => mobsQuery.entities.filter((e) => isMine(e) && e.health > 0);
  const find = (id: unknown) => mobsQuery.entities.find((e) => e.id === id) ?? null;
  const peers = (): Peer[] => (host ? friends() : [{ id: 0, x: 0, z: 0, all: true }]);
  const dropEntity = (e: Mob | null) => { if (e && !e.dyingUntil) ecs.remove(e); };
  const shownTo = (id: PlayerId) => { let seen = shown.get(id); if (!seen) shown.set(id, (seen = new Map())); return seen; };
  /** A record's mob as it stands in this world, null once it is gone from it (swept, or never drawn). */
  const drawn = (r: Known): Mob | null => (r.entity && ecs.has(r.entity) ? r.entity : (r.entity = null));

  const holds = createHoldSync({
    find, send: tellBlow, record: (id) => named(id),
    heeds(from, id) { const r = known.get(id), p = r ?? find(id)?.position; return !host || r?.owner === from || (!!p && near(from, p)); },
    hearers: (id) => (host ? friends().map((f) => f.id).filter((to) => shown.get(to)?.has(id) || known.get(id)?.owner === to) : [0]),
  });
  /** Into the world with it, holding what was said of it before it was drawn here. */
  const draw = (r: Known, e: Mob) => { ecs.add(e); if (r.held) holds.wear(e, r.held); r.held = null; };

  /* ---------- what this browser tells the others ---------- */

  /** Four times a second: introduce the mobs that came near each peer, tell what changed about them, take leave of the rest. */
  function roll() {
    const list = mine();
    texts.clear();
    for (const e of list) {
      const m = packMob(e);
      texts.set(e.id, { m, text: JSON.stringify(m.f), x: e.position.x, y: e.position.y, z: e.position.z });
    }
    if (host) for (const r of known.values()) lead(r);
    for (const p of peers()) {
      const seen = shownTo(p.id);
      const still = new Set<number>();
      const offer = (id: number, rec: { m: PackedMob; text: string } & Point, owner: PlayerId) => {
        const d = p.all ? 0 : Math.hypot(rec.x - p.x, rec.z - p.z);
        const had = seen.get(id);
        if (d > (had === undefined ? SHOW_M : HIDE_M)) return;
        still.add(id);
        if (had === rec.text) return;
        seen.set(id, rec.text);
        send(p.id, { t: 'mob', o: owner, m: rec.m, p: [rec.x, rec.y, rec.z] });
        if (had === undefined) holds.greet(p.id, id);
      };
      for (const [id, rec] of texts) offer(id, rec, self());
      if (host) for (const [id, rec] of known) if (rec.owner !== p.id) offer(id, rec, rec.owner);
      for (const id of seen.keys()) {
        if (still.has(id)) continue;
        seen.delete(id);
        // One that is now that peer's own to run has not gone anywhere.
        if (known.get(id)?.owner !== p.id) send(p.id, { t: 'gone', id });
      }
    }
  }

  /** How many blows each mob run here has taken; what seeps into it is none (systems/CombatSystem.tsx). */
  const taken = new WeakMap<Mob, { last: number; n: number }>();
  const blowsOn = (e: Mob) => {
    let t = taken.get(e);
    if (!t) taken.set(e, (t = { last: e.lastHit, n: 0 }));
    if (t.last !== e.lastHit) { t.last = e.lastHit; t.n += 1; }
    return blowsIn(t.n * M.blow);
  };
  /** The mobs for one peer's state packet, as net/codec.js takes them, nearest first when there are more than `room`. */
  function snapshot(peer: Peer, room: number): MobState[] {
    const seen = shown.get(peer.id);
    if (!seen || seen.size === 0) return [];
    const now = worldNow();
    const out: MobState[] = [];
    for (const e of mobsQuery.entities) {
      if (!isMine(e) || !(e.health > 0) || !seen.has(e.id)) continue;
      out.push({
        id: e.id, x: e.position.x, y: e.position.y, z: e.position.z, rotation: e.rotation, health: e.health,
        flags: (e.isAggro ? M.aggro : 0) | (e.isMoving ? M.moving : 0) | blowsOn(e),
        windup: hops(e) ? 0 : Math.max(0, (e.windupUntil || 0) - now), stagger: Math.max(0, (e.staggerUntil || 0) - now),
        struck: e.lastAttackTime ? now - e.lastAttackTime : 1020, prey: e.prey,
      });
    }
    if (host) for (const r of known.values()) if (r.owner !== peer.id && seen.has(r.id) && r.at) out.push(r);
    if (out.length > room) {
      const far = (m: Flat) => (peer.all ? 0 : (m.x - peer.x) ** 2 + (m.z - peer.z) ** 2);
      out.sort((a, b) => far(a) - far(b));
      out.length = room;
    }
    return out;
  }

  /** Whose squad each monster went to that was bound; and those bound here, or passed on by the leader, that somebody else ran, with whom that was
   *  told to: two who bind one in the same moment both have it until its runner says who was first. */
  const boundBy = new Map<number, PlayerId>(), bids = new Map<number, PlayerId>();
  /** The one the player's hand has asked its runner for. */
  let wanted = { id: -1, until: 0 };
  /** Once a second, and at once when this browser is about to stop: hand each mob to the browser that should run it. */
  function settle() {
    const all = everyone(), leaving = all.some((p) => p.id === self() && p.away);
    for (const e of mine()) {
      if ((e.gripped || e.id === wanted.id && performance.now() < wanted.until) && !leaving) continue; // in a hand or on its way there, hanging or thrown: it goes once it is on its feet
      if (e.isStatic) continue; // nothing to run: it stays with whoever put it there
      const to = ownerFor(e.position.x, e.position.z, self(), all);
      if (to !== self()) give(e, to);
    }
    if (!host) return;
    for (const r of [...known.values()]) {
      const owner = all.find((p) => p.id === r.owner);
      if (owner && !owner.away && r.owner !== self()) continue;
      rehome(r, all, !owner);
    }
  }

  /** The directors' word on a mob a friend runs: what they wrote on the copy here goes to its runner. */
  function lead(r: Known) {
    const e = drawn(r);
    if (!e || r.owner === self()) return;
    const f = ledFacts(e);
    const text = JSON.stringify(f);
    if (text === r.led) return;
    r.led = text;
    send(r.owner, { t: 'lead', id: r.id, f });
  }

  /** A mob whose runner left or looked away: to the host, to another friend near it, or, with nobody left who ran it, gone. */
  function rehome(r: Known, all: Player[], gone: boolean) {
    const to = ownerFor(r.x, r.z, -1, all);
    if (to === 0) { adopt(r); return; }
    if (to > 0 && to !== r.owner) {
      r.owner = to;
      r.led = null;
      send(to, { t: 'give', to, m: r.m, p: [r.x, r.y, r.z], r: r.rotation, h: r.health, a: !!(r.flags & M.aggro), w: 0 });
    } else if (gone) forget(r.id);
  }

  function give(e: Mob, to: PlayerId) {
    const now = worldNow(), m = packMob(e), pos = at(e);
    if (e.fought) twins.strikes(e); // what its next page knows of that is nothing
    if (!host && !shownTo(to).has(e.id)) send(to, { t: 'mob', o: self(), m, p: pos });
    send(to, { t: 'give', to, m, p: pos, r: e.rotation, h: e.health, a: !!e.isAggro, w: Math.max(0, (e.windupUntil || 0) - now) });
    // Its blow ends with its run here: it would land, with nothing to read, on the moment it came back.
    Object.assign(e, { remote: true, act: '', actPhase: '', rushing: false });
    const rec = record(e.id, to, m, pos);
    rec.entity = e;
    Object.assign(rec, { rotation: e.rotation, health: e.health, flags: e.isAggro ? M.aggro : 0, led: JSON.stringify(ledFacts(e)) });
    shownTo(to).delete(e.id);
  }

  function adopt(r: Known) {
    const e = drawn(r) ?? unpackMob(r.m, r.x, r.y, r.z);
    r.owner = self();
    if (!e) return null; // of a kind whose chunk is still on its way: show() takes it when it is known
    const had = r.entity === e;
    known.delete(r.id);
    // The host draws it still, and must hear of its end though that comes before the next roll.
    if (!host) shownTo(0).set(r.id, r.text);
    delete e.remote;
    e.moveTimer = 0;
    e.isAggro = !!(r.flags & M.aggro);
    if (r.health > 0) e.health = Math.min(r.health, e.maxHealth);
    if (!had) draw(r, e);
    return e;
  }

  function record(id: number, owner: PlayerId, m: PackedMob, [x, y, z]: Triple): Known {
    const text = JSON.stringify(m.f);
    let r = known.get(id);
    if (!r) {
      const [oldest] = known.keys();
      if (known.size >= MAX_MOBS && oldest !== undefined) forget(oldest);
      known.set(id, (r = { id, owner, m, text, x, y, z, rotation: 0, health: 0, flags: 0, windup: 0, stagger: 0, struck: 1020, at: 0, entity: null, blowAt: 0, led: null }));
    }
    return Object.assign(r, { owner, m, text, x, y, z });
  }

  function forget(id: number) {
    const r = known.get(id);
    if (!r) return;
    known.delete(id);
    dropEntity(drawn(r));
  }

  /** Near records are drawn, far ones are only kept. One the leader's directors move or a mission placed stays, for them to go on
   *  with: a mission that found its guardian gone would place another. */
  function show() {
    const p = me();
    for (const r of known.values()) {
      if (r.owner === self()) { adopt(r); continue; }
      const d = Math.hypot(r.x - p.x, r.z - p.z);
      const e = drawn(r);
      if (!e && d <= SHOW_M) {
        const n = unpackMob(r.m, r.x, r.y, r.z);
        if (!n) continue;
        n.remote = true;
        if (r.health > 0) n.health = r.health;
        r.entity = n;
        draw(r, n);
      } else if (e && d > HIDE_M && !(host && (e.siegeRole != null || e.holdKey != null || e.mission != null))) {
        if (host) lead(r); // the night may have let it go in this very frame: with its body gone there is nothing left to tell whoever runs it by
        r.held = holds.of(e);
        dropEntity(e);
        r.entity = null;
      }
    }
  }

  /* ---------- what the others tell this browser ---------- */

  /** Whether this browser's player is near enough to `p` to be shown what happens there. */
  const inView = (p: Triple) => { const m = me(); return !m.away && Math.hypot(m.x - p[0], m.z - p[2]) < SHOW_M; }; // a page nobody looks at would keep it all for when they are back
  /** To every friend but the one it came from; the host alone is asked. */
  const passOn = (from: PlayerId, msg: Message & { p: Triple }) => { if (host) for (const f of friends()) if (f.id !== from && Math.hypot(f.x - msg.p[0], f.z - msg.p[2]) < HIDE_M) send(f.id, msg); };
  // Its type need not be known yet: the creatures' own chunk may still be on its way here, and show() draws it after.
  const packed = (m: unknown): m is PackedMob => isObject(m) && isInt(m.id) && m.id > 0 && typeof m.y === 'string' && m.y.length < 40;

  /** One peer's mobs from its state packet. `from` may only move the mobs it runs; the host speaks for everyone's. */
  function onState(from: PlayerId, mobs: MobState[]) {
    const now = worldNow();
    const wall = performance.now();
    const p = me();
    for (const m of mobs) {
      const r = known.get(m.id);
      if (!r || (host && r.owner !== from)) continue;
      const struck = r.at && m.health < r.health && blowsIn(m.flags) !== blowsIn(r.flags);
      const wound = r.windup > 0;
      const notices = r.at > 0 && !(r.flags & M.aggro) && !!(m.flags & M.aggro);
      const calm = !(r.flags & M.aggro);
      Object.assign(r, m, { at: wall });
      const e = drawn(r);
      if (!e || e.dyingUntil) continue;
      e.position.set(m.x, m.y, m.z);
      e.rotation = m.rotation;
      // Lured here and its browser not told yet (untold): it stays so till it is.
      e.isAggro = !!(m.flags & M.aggro) || (!!e.isAggro && calm && now - (r.roused ?? -Infinity) > 500);
      e.isMoving = !!(m.flags & M.moving);
      e.prey = m.prey;
      // A blow struck here shows at once; its browser's count catches up a moment later, so it is not raised meanwhile.
      if (m.health < e.health || wall - r.blowAt > 500) e.health = Math.max(1, m.health);
      // What burns it is no blow: it would jerk and whiten at every tick.
      if (struck && wall - r.blowAt > 500) e.lastHit = wall;
      const until = m.windup > 0 ? now + m.windup : 0;
      if (!((e.staggerUntil || 0) > now) && Math.abs((e.windupUntil || 0) - until) > 60) e.windupUntil = until;
      if (m.windup > 0 && !wound) e.windupMs = m.windup;
      // One too far off to be heard takes no turn from one that is near.
      const cry = notices && !e.passive && Math.hypot(m.x - p.x, m.z - p.z) < SNARL_M ? noticeCry(e.type, wall) : null;
      if (cry) useGameStore.getState().playSpatialSound?.(cry, [m.x, m.y, m.z], 0.9, SNARL_M);
      if (m.windup > 0 && !wound) emit(EVENTS.windupStart, e.type, [m.x, m.y, m.z], e);
      if (m.stagger > 0 && now + m.stagger > (e.staggerUntil || 0) + 60) {
        e.staggerUntil = now + m.stagger;
        if (e.great) e.downUntil = e.staggerUntil;
        e.windupUntil = 0;
        r.seenStagger = e.staggerUntil;
      }
      if (m.struck < 1000) e.lastAttackTime = now - m.struck;
    }
  }

  /** What is left of the harm that a stranger may do now. */
  const harm = new Map<PlayerId, { left: number; at: number }>();
  function held(from: PlayerId, d: number) {
    const p = everyone().find((q) => q.id === from), now = performance.now(), a = blowOf(p ?? {}) * BLOWS_WORTH, was = harm.get(from);
    const left = Math.min(a * WORTH_S, (was?.left ?? a * WORTH_S) + (was ? (now - was.at) / 1000 : 0) * a), took = Math.min(d, left);
    harm.set(from, { left: left - took, at: now });
    return took;
  }
  const may = (from: PlayerId, of = budgets) => {
    let past = of.get(from);
    if (!past) of.set(from, (past = allowance(MAX_BLOWS_PER_S, () => mends(from))));
    return past() <= 0;
  };

  /** Whether player `id` is near enough to have touched what is at `p`. */
  const near = (id: PlayerId, p: Flat, m = REACH_M) => everyone().some((q) => q.id === id && Math.hypot(q.x - p.x, q.z - p.z) <= m);
  /** Whether the leader takes word of one more mob from this friend. */
  const mayBring = (from: PlayerId, id: number) => {
    const alive = new Set(mobsQuery.entities.map((e) => e.id));
    let n = 0;
    for (const [mob, by] of brought) if (!known.has(mob) && !alive.has(mob)) brought.delete(mob); else if (by === from) n += 1;
    if (n >= MAX_THEIRS || alive.size >= MAX_MOBS) return false;
    brought.set(id, from);
    return true;
  };
  /** What a blow of a friend's mob takes at most: as hard as its kind's hardest is known to hit here, whatever its browser says of this one. */
  const atMost = (d: number, r: Known | undefined) => Math.min(d, isNumber(r?.m.f.damage) ? r.m.f.damage * HARDEST : 500);
  /** Whether a mob that friend runs stands where this was thrown from. */
  const throwsFrom = (from: PlayerId, r: Known | undefined, p: Triple) => r?.owner === from && Math.hypot(r.x - p[0], r.z - p[2]) <= LOOSED_M;
  /** The record of the mob a message names. */
  const named = (id: unknown) => (isInt(id) ? known.get(id) : undefined);

  const handlers: Handlers = {
    mob(from, { o, m, p }) {
      if (!packed(m) || !isPlace(p)) return;
      if (bound.has(m.id)) return; // said before the server heard that it is this player's now
      const owner = host ? from : o;
      if (!isInt(owner) || owner === self() || isMine(find(m.id))) return; // already run here
      const had = known.get(m.id);
      if (host && (had ? had.owner !== from : !mayBring(from, m.id))) return;
      const was = had?.m.f ?? null;
      const r = record(m.id, owner, host ? vetted(m, was) : m, had ? [had.x, had.y, had.z] : p);
      const e = drawn(r);
      if (!e) return;
      applyFacts(e, r.m.f, was, host ? isRunners : null);
    },
    gone(from, { id }) {
      if (isInt(id)) bound.delete(id);
      const r = named(id);
      if (r && (!host || r.owner === from)) forget(r.id);
    },
    give(from, { to: named, m, p, r: rotation, h, a, w }) {
      const to = host ? named : self();
      if (!packed(m) || !isPlace(p) || !isInt(to)) return;
      const had = known.get(m.id);
      if (isMine(find(m.id))) return;
      if (host && had?.owner !== from) return; // the leader hears of a mob before it can be handed to anyone
      const was = had?.m.f ?? null;
      const r = record(m.id, to, host ? vetted(m, was) : m, p);
      const windup = inRange(w, 0, 1000, 0);
      Object.assign(r, { health: inRange(h, 0, 60000, 0), rotation: isNumber(rotation) ? rotation : 0, flags: a ? M.aggro : 0, led: null });
      const e = drawn(r);
      if (e) { applyFacts(e, r.m.f, was); e.position.set(p[0], p[1], p[2]); }
      // The giver draws it still, and must hear of it from here on.
      if (host) shownTo(from).set(m.id, r.text);
      if (to === self()) {
        const took = adopt(r);
        if (took) took.windupUntil = windup > 0 ? worldNow() + windup : 0;
      } else if (friends().some((f) => f.id === to && !f.away)) send(to, { t: 'give', to, m: r.m, p, r: r.rotation, h: r.health, a: !!a, w: windup });
      else rehome(r, everyone().filter((q) => q.id !== to), true);
    },
    lead(from, { id, f }) {
      const e = find(id);
      if (!host && isMine(e) && isObject(f)) applyFacts(e, f, ledFacts(e), isLed);
    },
    // Only what directs the world takes a mob out of it, and that is the leader.
    retire(from, { id }) {
      const e = find(id);
      if (!host && isMine(e)) retireMob(e);
    },
    hit(from, msg) {
      const blow = readHit(msg);
      if (!blow || !may(from)) return;
      const r = host ? named(blow.id) : null;
      if (r) { if (r.owner !== from) send(r.owner, { t: 'hit', ...blow, b: from }); return; }
      const e = find(blow.id);
      if (!isMine(e) || !(e.health > 0)) return;
      const { k, g, s, l } = blow;
      const by = host ? from : isInt(msg.b) ? msg.b : 0;
      // The leader's missions stagger a guardian from wherever the leader is.
      if (by && !near(by, e.position, led ? STRANGER_M : REACH_M)) return;
      const d = led && host ? held(from, Math.min(blow.d, e.health)) : blow.d;
      const now = worldNow();
      // A friend's parry throws a great one open for its moment, and no blow of theirs for longer (game/greatOnes.ts).
      if (s > 0 && e.great) holdGreat(e, now + Math.min(s, BALANCE.opensMs)); else if (s > 0) e.staggerUntil = Math.max(e.staggerUntil || 0, now + s);
      if (blow.w && !e.great) e.windupUntil = 0;
      if (blow.a) e.isAggro = true;
      if (blow.p) e.parriedAt = now;
      if (l) {
        e.spellSlowMult = l[0];
        e.spellSlowUntil = worldNow() + l[1];
      }
      if (d > 0) {
        e.hitBy = by;
        // A friend's squad or a trap of theirs strikes for nobody's reward, as here.
        GameMethods.damageMob?.(e.id, d, blow.y, blow.o ? 'friend' : 'ally', !!blow.q, { great: blow.h, wanted: blow.n });
      }
      if (k) {
        const len = Math.hypot(k[0], k[1]);
        const c = len > 60 ? 60 / len : 1;
        e.knockback = [k[0] * c, 0, k[1] * c];
        if (len > 0) e.hitDirection = new THREE.Vector3(k[0] / len, 0, k[1] / len);
      } else if (d > 0) e.knockback = null;
      if (g) throwMob(e, g[0], g[1], MAX_THROW_M);
    },
    kill(from, { id, b, p }) {
      const r = named(id);
      if (!r || (host && r.owner !== from)) return;
      const by = isInt(b) ? b : -1;
      const at: Triple = isPlace(p) ? p : [r.x, r.y, r.z];
      if (host) pass(from, r.id, { t: 'kill', id: r.id, b: by, p: at });
      const e = drawn(r);
      known.delete(r.id);
      // One that splits does so however far off it was: its two are counted as that friend's, who may say this as often as they like.
      const apart = host && r.m.f.affix === 'split' && !e?.dyingUntil ? unpackMob(r.m, ...at) : null;
      if (apart) for (const two of GameMethods.comesApart?.(apart) ?? []) brought.set(two, from);
      if (!e || e.dyingUntil) return;
      e.position.set(at[0], at[1], at[2]);
      e.health = 0;
      const cry = painVoice(e, performance.now());
      if (cry) useGameStore.getState().playSpatialSound?.(cry, [at[0], at[1] + 1, at[2]]);
      GameMethods.killMob?.(e, whose(e, by));
    },
    strike(from, { id, to, y, d, p }) {
      if (!isInt(id) || !isNumber(d) || !(d > 0) || !isPlace(p)) return;
      const type = typeof y === 'string' ? y.slice(0, 20) : 'melee';
      const r = named(id);
      if (host && r?.owner !== from) return;
      const at: Triple = r ? [r.x, r.y, r.z] : p; // where it is known to stand
      const damage = atMost(d, r);
      if (host && to !== 0) {
        if (isInt(to) && friends().some((f) => f.id === to)) send(to, { t: 'strike', id, to, y: type, d: damage, p: at });
        return;
      }
      if (!may(from)) return;
      const e = r?.entity;
      if (e && (e.unmade || (e.staggerUntil || 0) > worldNow())) return; // nobody here can see it yet, or the dodge that staggered it here was in time
      // The blow was thrown at where this player stood a moment ago: a step out of its reach since is a miss.
      const q = me();
      if (Math.hypot(q.x - at[0], q.z - at[2]) > 6) return;
      const st = useGameStore.getState();
      st.damagePlayer?.(...damageArgsForAttack({ id, type, damage, position: at }));
      st.playSpatialSound?.('attack', at, 1.1, 15);
    },
    arrow(from, { p, q, d, o, v }) {
      if (!isPlace(p) || !isPlace(q) || !may(from)) return;
      const r = named(o);
      if (host && !throwsFrom(from, r, p)) return;
      const damage = isNumber(d) && d >= 0 ? atMost(d, r) : undefined;
      const speed = isNumber(v) && v >= 4 && v <= 60 ? v : undefined;
      const owner = isInt(o) ? o : undefined;
      passOn(from, { t: 'arrow', p, q, d: damage, o: owner, v: speed });
      if (inView(p)) useGameStore.getState().spawnEnemyProjectile?.(p, q, { damage, owner, speed });
    },
    // A ring, a thrown fire or a lane a monster run elsewhere put on the ground: this browser judges it against its own player.
    hazard(from, msg) {
      const h = readHazard(msg);
      if (!h || !may(from)) return;
      const r = named(h.o);
      if (host && !throwsFrom(from, r, h.f ?? h.p)) return;
      if (h.d !== undefined) h.d = atMost(h.d, r);
      if (h.b !== undefined) h.b = atMost(h.b, r);
      passOn(from, { t: 'hazard', ...h });
      if (!inView(h.p) && !(h.f && inView(h.f))) return;
      spawnHazard({ kind: h.k, x: h.p[0], y: h.p[1], z: h.p[2], r: h.r, warnMs: h.w, damage: h.d, owner: h.o, from: h.f, ttlMs: h.l, tickMs: h.i, height: h.h, burn: h.b });
    },
    holds(from, msg) { if (may(from, told)) holds.heard(from, msg); },
    // Each is held to what one that came alone is.
    blows(from, { a }) {
      if (!host || !Array.isArray(a)) return;
      for (const one of a.slice(0, MOST_TOGETHER)) if (isObject(one) && (one.t === 'hit' || one.t === 'holds')) dispatch(handlers, from, one as { t: string });
    },
    // A friend bound this mob into their squad: it is theirs now, and no longer in the crowd.
    bound(from, { id, b }) {
      if (!isInt(id)) return;
      if (led && host) {
        // A stranger's: held to what the snare takes. Of one it does not take they are told so, and shown it again as it stands.
        const e = find(id);
        if (!isMine(e) || !(e.health > 0)) return;
        if (may(from) && snareTakes(e) && near(from, e.position, SNARED_M)) { retireMob(e); return; }
        shown.get(from)?.delete(e.id);
        send(from, { t: 'bound', id: e.id });
        return;
      }
      if (led) {
        const ally = bound.get(id);
        if (!ally) return;
        bound.delete(ally.id);
        const body = alliesQuery.entities.find((e) => e === ally);
        if (body) ecs.remove(body); else if (!leavesHome(useGameStore, id)) return;
        useGameStore.getState().addNotification?.('coop.brokeFree', 'info');
        return;
      }
      const by = host ? from : isInt(b) ? b : 0, r = named(id);
      if (r) {
        if (host && r.owner !== from) { send(r.owner, { t: 'bound', id, b: from }); bids.set(id, r.owner); }
        if (host && near(from, r)) { emit(EVENTS.mobBound, id); twins.went(id, from, r.owner); }
        forget(id);
        boundBy.set(id, from);
        return;
      }
      const e = find(id), whose = boundBy.get(id);
      if (isMine(e) && (!host || (canBind(e) && near(from, e.position)))) { emit(EVENTS.mobBound, id); retireMob(e); boundBy.set(id, by); if (e.fought) twins.strikes(e); twins.went(id, by); }
      else if (isMine(e) || (whose !== undefined && whose !== by)) send(from, { t: 'lost', id, ...(!host && { b: by }) });
    },
    // Given its twin they have it: what stands there till the leader's next roll says that it is gone is not to be bound as well.
    twin(_from, { id, b }) { if (!host && isInt(id) && isInt(b) && twins.went(id, b)) forget(id); },
    lost(from, { id, b }) {
      if (!isInt(id) || bids.get(id) !== from) return;
      bids.delete(id);
      const by = host && isInt(b) ? b : self();
      if (by !== self()) { if (boundBy.get(id) === by) send(by, { t: 'lost', id }); boundBy.set(id, from); return; }
      const ally = alliesQuery.entities.find((e) => e.id === id);
      if (twins.keeps(ally ?? sentHome(id), isInt(b) && !host ? b : from)) return;
      if (ally) ecs.remove(ally); else if (!leavesHome(useGameStore, id)) return;
      useGameStore.getState().addNotification?.('coop.bindLost', 'info');
    },
    // Only what a hand can lift is given: no guardian, and none in another's (powers/bodies.ts grip lifts it for a minute).
    take(from, { id, b }) {
      if (!may(from)) return;
      const r = host ? named(id) : undefined, by = host ? from : isInt(b) ? b : 0;
      if (r) { if (r.owner !== from) send(r.owner, { t: 'take', id: r.id, b: from }); return; }
      const e = find(id), hangs = (e?.liftedUntil ?? 0) - worldNow();
      if (isMine(e) && e.health > 0 && (!e.gripped || (hangs > 0 && hangs < 30000)) && isHostile(e) && !e.crusted && !e.isStatic && !isMighty(e) && near(by, e.position)) give(e, by);
    },
  };

  /** What this browser's verbs left on the copy of a mob that its runner has not heard of. */
  function untold(r: Known, e: Mob, now: number) {
    const { spellSlowUntil = 0, spellSlowMult = 1, staggerUntil = 0 } = e;
    const l: [number, number] | null = spellSlowUntil > now && spellSlowUntil !== r.seenSlow ? [spellSlowMult, spellSlowUntil - now] : null;
    if (l) r.seenSlow = spellSlowUntil;
    const s = staggerUntil > now && staggerUntil > (r.seenStagger ?? 0) + AGAIN_MS ? staggerUntil - now : 0;
    if (s) r.seenStagger = staggerUntil;
    const a = e.isAggro && !(r.flags & M.aggro) && now - (r.roused ?? -Infinity) > 500;
    if (a) r.roused = now;
    const p = (e.parriedAt ?? 0) > Math.max(r.toldParry ?? 0, now - 1000) || undefined; // not one of before it was handed over
    if (p) r.toldParry = e.parriedAt!;
    return { s, w: s > 0, l, a, p };
  }

  /** What moves it with no blow, a hole that draws it in or a gust: the first of it at once, and what draws at it in every frame in words that
   *  each stand for the frames till the next. */
  function pulled(r: Known, e: Mob, wall: number): [number, number] | null {
    if (e.slide) { r.pull = { x: e.slide.x, z: e.slide.z, on: !!r.pull }; e.slide = null; }
    const since = wall - (r.pulledAt ?? -Infinity);
    if (!r.pull || since < AGAIN_MS) return null;
    const { x, z, on } = r.pull, k = on ? drawnOver(since) : 1;
    r.pull = null;
    r.pulledAt = wall;
    return [x * k, z * k];
  }

  /** One of `blows` to whoever runs the mob it landed on. */
  function blowOut(key: string, { e, d, y, own, seeps, how }: Landed, now: number) {
    const r = known.get(e.id), k = e.knockback, g = e.slide;
    blows.delete(key);
    if (!r) return;
    tellBlow(r.owner, { t: 'hit', id: e.id, d, y, o: own, q: seeps || undefined, h: how.great, n: how.wanted, k: k ? [k[0], k[2]] : null, g: g ? [g.x, g.z] : null, ...untold(r, e, now) });
    // Its runner throws it, and this screen sees it go from there.
    e.knockback = null;
    e.slide = null;
  }

  /** Tell every peer who was shown mob `id`, but `from`, and count it as gone from their screens. */
  function pass(from: PlayerId, id: number, msg: Message) {
    for (const [pid, seen] of shown) {
      if (!seen.delete(id) || pid === from) continue;
      send(pid, msg);
    }
  }

  /** Whose kill it is for the player at this browser: their own, or a friend's nearby that they fought beside. */
  function whose(e: Mob, by: PlayerId): DamageSource {
    if (by === self()) return 'player';
    if (by < 0) return 'hazard';
    const p = me();
    return p.alive && Math.hypot(p.x - e.position.x, p.z - e.position.z) <= SHARE_M ? 'player' : 'friend';
  }

  net.hit = (e, damage, type, source, seeps = false, how = {}) => {
    const r = known.get(e.id);
    if (!r) return;
    twins.strikes(e);
    const now = r.blowAt = performance.now(), own = isPlayerSource(source) || source === 'ally' && ownChild(), key = `${e.id} ${type} ${own} ${seeps}`;
    const b = blows.get(key) ?? { e, d: 0, y: type, own, seeps, due: Infinity, how: {} };
    b.d += Math.round(damage);
    if (how.great !== undefined) b.how.great = b.how.great || how.great;
    if (how.wanted) b.how.wanted = true;
    b.due = Math.min(b.due, now + (source === 'player-dot' ? TICKS_MS : 0));
    blows.set(key, b);
  };
  net.strike = (prey, a) => send(prey, { t: 'strike', id: a.id, to: prey, y: a.type, d: a.damage, p: a.position });
  const toAll = (msg: Message & { p: Triple }) => { if (host) passOn(self(), msg); else send(0, msg); };
  net.arrow = (p, q, shot = {}) => toAll({ t: 'arrow', p, q, d: shot.damage, o: shot.owner ?? undefined, v: shot.speed });
  net.hazard = (h) => toAll({
    t: 'hazard', k: h.kind, p: [h.x, h.y, h.z], r: h.r, w: Math.max(1, h.warnMs - h.age), d: h.damage, o: h.owner,
    f: h.kind === 'lob' || h.kind === 'line' ? [h.fx, h.fy, h.fz] : null, l: h.ttlMs, i: h.tickMs, h: h.height, b: h.burn,
  });
  net.killed = (e, source) => {
    const by = isPlayerSource(source) ? self() : source === 'friend' ? e.hitBy ?? -1 : -1;
    pass(-1, e.id, { t: 'kill', id: e.id, b: by, p: at(e) });
    return source === 'friend' ? whose(e, by) : source;
  };
  net.retire = (e) => { const r = known.get(e.id); if (r) send(r.owner, { t: 'retire', id: e.id }); };
  net.runs = (id) => typeof id === 'number' && known.has(id);
  // A server gives none away, so there the hand takes up a stone at once.
  if (!led) net.takes = (e) => {
    const r = known.get(e.id);
    if (!r) return;
    wanted = { id: e.id, until: performance.now() + 1000 };
    send(r.owner, { t: 'take', id: e.id });
  };
  net.taken = (e) => {
    boundBy.set(e.id, self());
    twins.went(e.id, self(), known.get(e.id)?.owner);
    if (e.remote) {
      if (together) { // how weak it is was struck a moment ago, and has to be known first
        for (const [key, b] of blows) if (b.e === e) blowOut(key, b, worldNow());
        tellSaved(performance.now());
        bound.set(e.id, e);
      }
      const owner = known.get(e.id)?.owner ?? 0;
      bids.set(e.id, host ? owner : 0);
      send(owner, { t: 'bound', id: e.id });
      known.delete(e.id);
      delete e.remote;
    } else if (!host && !led) send(0, { t: 'bound', id: e.id }); // so that no third player gets it too, in the moment before it is gone from theirs
  };
  net.groundFor = (x, z) => friends().some((f) => !f.away && f.alive && Math.hypot(f.x - x, f.z - z) <= TAKE_M);
  net.spawnsHere = () => {
    if (led) return false;
    if (host) return true;
    const p = me();
    // The host's own ring, and a friend's with a lower number, already fill the land round this player.
    return friends().every((f) => f.away || f.id > self() || Math.hypot(f.x - p.x, f.z - p.z) > TAKE_M);
  };

  return {
    roll,
    settle,
    snapshot,
    onState,
    /** The leader's world clock as its last packet had it. Followed in steps, so what was told of a moment stays told. */
    leaderClock(t: number) { const d = Math.round(t - worldNow()); if (Math.abs(d - leaderAhead()) > 60) setLeaderAhead(d); },
    /** Every frame, before the mobs' own systems: send the blows landed since, with what the verb that struck them left on the mob. */
    flush() {
      const now = worldNow(), wall = performance.now();
      for (const [key, b] of blows) if (wall >= b.due || b.e.knockback || b.e.slide || !known.has(b.e.id)) blowOut(key, b, now);
      rolled += 1;
      holds.step(rolled % 15 === 0);
      // What is done to a mob with no blow is told too: a dodge that staggered it, ice under it, a lure that turned it, a hole that draws it in.
      for (const r of known.values()) {
        const e = drawn(r);
        if (!e) continue;
        const mark = untold(r, e, now), g = pulled(r, e, wall);
        if (mark.s || mark.l || mark.a || mark.p || g) tellBlow(r.owner, { t: 'hit', id: r.id, d: 0, y: 'physical', k: null, g, ...mark });
      }
      if (saved.length && wall - savedAt >= TOGETHER_MS) tellSaved(wall);
      show();
    },
    /** A message from player `from`; whether it was one of this file's. */
    on: (from: PlayerId, msg: { t: string }) => dispatch(handlers, from, msg),
    left(id: PlayerId) { shown.delete(id); budgets.delete(id); told.delete(id); harm.delete(id); },
    /** The world is one player's again: the host keeps the mobs near them, and the rest go. */
    stop() {
      for (const r of [...known.values()]) { if (host && drawn(r)) adopt(r); else forget(r.id); }
      holds.stop();
      Object.assign(net, { hit: null, strike: null, arrow: null, hazard: null, throws: null, takes: null, killed: null, taken: null, retire: null, runs: null, groundFor: null, spawnsHere: null });
    },
    /** @internal tests and the dev readout */
    known,
  };
}
