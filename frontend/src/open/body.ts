// body.ts: a hero that a program plays, in a world that leads itself (src/open/leader.ts). A program is told what is round it and says
// what to do, seconds apart; this does it, step by step, and says it to the game as a player's page would, so that it is held to
// the same rules: what it may dig, how hard a blow may land, how fast it may speak. It cannot do more than a new player can, and what
// it says to people is one of the eight pictures they have too.
import { blowLands, feetOf } from '../combat/blowPath.ts';
import { isHostile } from '../combat/targeting.ts';
import type { Mob } from '../ecs/entity.ts';
import { AS_THEY_CAME, lookCode } from '../game/looks.ts';
import { mobsQuery } from '../ecs/world.ts';
import { arrowLaunch, makeArrow, stepEnemyProjectiles, type Arrow } from '../game/enemyProjectiles.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS, isDayAtUnit } from '../game/dayNight.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { encodeState, P } from '../net/codec.ts';
import type { Link } from '../net/link.ts';
import { isNumber, isPlace, type CellEntry, type Heard, type Message } from '../net/messages.ts';
import { nameText } from '../net/names.ts';
import { EYE_OVER_SOLES_M, type Friend } from '../net/play.ts';
import { EMOTE_KINDS, type EmoteKind } from '../net/ui/emotes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat, Point } from '../types/place.ts';
import { BLOCK_ID, type VoxelName } from '../world/blockIds.ts';
import { landmarkStanding } from '../world/landmarkField.ts';
import { nearestLandmark } from '../world/shrines.ts';
import { isCommon, isWhole, VILLAGE_M, WAY_M, WAY_SIDE_M, WHOLE_M } from '../world/common.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { Vector3 } from 'three';
import type { Land } from './land.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { STEP_UP } from '../game/localPath.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { stepTo, wayTo } from './ways.ts';

/** What it builds with. */
export const BUILDS = ['grass', 'dirt', 'stone', 'cobblestone', 'sand', 'snow', 'wood', 'leaves', 'glass', 'lantern'] as const satisfies readonly VoxelName[];
/** Health as a new player has it; one attacker's blows count this far apart, as theirs do (store/hero.ts). */
const HEALTH = 150, APART_MS = 500, MENDS_AFTER_MS = 6000, MENDS_A_S = 6, RISES_MS = 5000, UNHURT_MS = 3000;
/** A fight ends by itself when this much of its health is left, and goes no farther than this from where it began, metres, when no monster was named. */
const WORN = 0.4, FIGHTS_M = 24;
/** It steps out of a pack this far, and for no longer than this. */
const OUT_M = 14, AWAY_MS = 8000;
const PACE_MPS = 7, SAYS_MS = 100;
/** Its blade: a new player's, metres and ms. */
const REACH_M = 2.6, BLOW = 22, BLOW_MS = 600;
/** How far it builds and digs without a step, and how much at once. */
const HAND_M = 6, CELLS = 32;
/** What it is told of: this far for players and monsters, and for what was built. */
const SEES_M = 60, BUILT_M = 12, MOST_BUILT = 120;
/** The columns within that, the nearest first; and what a block is called. */
const ROUND = Array.from({ length: (2 * BUILT_M + 1) ** 2 }, (_, i): [number, number] => [(i % (2 * BUILT_M + 1)) - BUILT_M, Math.floor(i / (2 * BUILT_M + 1)) - BUILT_M]).filter(([x, z]) => Math.hypot(x, z) <= BUILT_M + 1).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
const NAMES = new Map((Object.keys(BLOCK_ID) as VoxelName[]).map((k) => [BLOCK_ID[k] as number, k]));
/** Old places it is told the way to: so many, within so many chunks; and it has found one from this near, metres. */
const PLACES = 3, PLACES_CHUNKS = 40, FOUND_M = 14;
/** It comes no nearer to a person than this, metres, and in a fight than that; builds and digs not nearer than this; and is by the Hearth within this, for the night to count. */
const ALOOF_M = 5, BEHIND_M = 4, ALOOF_IN_A_FIGHT_M = 1.5, AWAY_M = 8, KEEPS_M = 60;
/** It stays so near to one who asked for no company, going after them, for so long, ms. Then it goes nowhere near them till that is down to so much again, at this part of
 *  the pace, and only while it is away from them. By the Hearth
 *  all stand together, and nobody follows anybody there. */
const BESIDE_M = 16, BESIDE_MS = 20_000, WELL_MS = 5000, FORGIVEN = 1 / 5, HEARTH_M = 25;
/** With monsters this near behind it, it goes nowhere so near to a person, metres. */
const CHASED_M = 20, NOT_TO_M = 15;
/** Harmless animals are told of so near, and heights are given so far each way, metres. */
const HERD_M = 20, SURVEY_M = 6;
/** A person's last sign asks for company for so long, ms. */
const INVITES_MS = 180_000;
/** Whether a person lately showed that they want an agent near. */
export const invites = (f: Friend) => !!f.emote && ['help', 'follow', 'ready'].includes(f.emote.kind) && performance.now() - f.emote.at < INVITES_MS;
/** It points this seldom, and shows a sign. */
const POINTS_MS = 5000, SIGNS_MS = 4000;
/** An errand ends by itself after this long. */
const ERRAND_MS = 60_000;

/** What it has done, kept from one stay to the next (cloud/agents.ts). `places`: the old places it found, in every world; `found`: the last of those in the one it is in, by
 *  their chunk, with a star for one where it put a lantern; `lit`: how many of those. */
export interface Deeds { nights: number; felled: number; fallen: number; built: number; places: number; lit?: number; found: string[] }
/** The most places that are kept. */
const MOST_FOUND = 200;

/** What a program may ask of its body. */
export type Order =
  | { do: 'go'; x: number; z: number } | { do: 'follow'; player: number } | { do: 'fight'; monster?: number } | { do: 'stop' }
  | { do: 'build'; cells: { x: number; y: number; z: number; block: string }[] } | { do: 'dig'; cells: Point[] } | { do: 'say'; sign: string } | { do: 'relight' } | { do: 'survey' } | { do: 'point'; x: number; z: number };
/** What it takes up by itself: to step away. */
type Task = Order | { do: 'away'; x: number; z: number };

const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
const round = (v: number) => Math.round(v * 10) / 10;
/** A height as an agent is told it: to the nearest whole number it is the lowest free cell there, which a tenth would round twice. */
const height = (v: number) => Math.round(v * 100) / 100;
/** Somewhere on the ring round the Hearth where people come in, and not in what stands there. */
export function byTheFire(land: Land): Point {
  for (let tries = 0; ; tries++) {
    const a = Math.random() * Math.PI * 2, x = Math.cos(a) * 7, z = Math.sin(a) * 7, y = land.top(x, z) ?? HEARTH_Y + 1;
    if (land.floor(x, z, y) !== Infinity || tries > 20) return { x, y, z };
  }
}

/** Beside whom an owner's agents have been, for how long, ms, whom they are to leave alone for now, and when that was written down. */
export interface Manners { beside: Map<string, number>; wary: Set<string>; at: number }
export const newManners = (): Manners => ({ beside: new Map(), wary: new Set(), at: performance.now() });

const IN_THE_WAY = 'somebody stands in your way, and it is not kind to brush past them: wait, or go round by another place first';

export function makeBody({ land, friends, whose, loose = () => false, maySearch, blocks, why, deeds: done, manners = newManners(), keyOf = String }: { /** Of its owner's agents, whichever of them it was: to go out and come in again makes nothing good. */ manners?: Manners; /** A player's own key: their number is another each time. */ keyOf?: (id: number) => string; deeds?: Deeds; /** Whether a block of its own stands where others may clear it away. */ loose?: (key: string) => boolean; land: Land; friends: readonly Friend[]; /** What is built: a cell as it stands, and all of it written down, which it may not be yet. */ blocks: { at(key: string): number | undefined; settle(): void }; /** Why a cell that it asked for was refused. */ why?: (key: string) => string; /** Whether it may look for a way now: that is dear, and for the whole world's sake rationed. */ maySearch: () => boolean; /** 'mine' for its own hand's work, 'free', or 'another'. */ whose: (key: string) => 'mine' | 'another' | '' }) {
  const S = useGameStore.getState;
  const at = { x: 0, y: 0, z: 0 }, arrows: Arrow[] = [];
  const marks: { m: Heard<'hazard'>; due: number; until: number }[] = [];
  const struckBy = new Map<string, number>();
  /** Players who want to see nothing of it: it neither sees them nor walks with them. */
  const shuns = new Set<number>();
  let id = 0, health = HEALTH, alive = true, yaw = 0, seq = 0, swings = 0, hurts = 0, saidAt = 0, hurtAt = -Infinity, fellAt = 0, blowAt = 0, arrowsMade = 0;
  let order: Task = { do: 'stop' }, since = 0, from: Flat = { x: 0, z: 0 }, hale = false, roseAt = -Infinity, led: number | null = null, flame: number | null = null, showed = '', way: Point[] = [], wayAt = 0, wayGoal: Flat | null = null, stuck = 0;
  const deeds: Deeds = { nights: 0, felled: 0, fallen: 0, built: 0, places: 0, lit: 0, ...done, found: [...done?.found ?? []] }, began = { ...deeds }, cameAt = performance.now();
  /** Whether it is night, and whether it was here when the night fell. */
  let dark: boolean | null = null, fromDusk = false, lookedAt = 0;
  /** Of this night: how often it was looked whether it is by the Hearth, how often it was, and the blows and the fire it gave. */
  const watch = { looks: 0, by: 0, did: 0 };
  /** What hurt it since it was last told, and how much; and its blows that met a wall, one after another. */
  const wounds = new Map<string, { n: number; hurt: number }>(), downed = new Map<string, number>();
  let walled = 0, pointedAt = -Infinity, signedAt = -Infinity, barredAt = 0, walkedAt = -Infinity;
  const { beside, wary } = manners;
  for (const [k, ms] of beside) { const left = ms - (performance.now() - manners.at) * FORGIVEN; if (left > 0) beside.set(k, left); else beside.delete(k); if (left < WELL_MS) wary.delete(k); }
  let came = 'you came in';
  const news: string[] = [];
  const tell = (what: string) => { news.push(what); if (news.length > 12) news.shift(); };
  const eye = () => ({ x: at.x, y: at.y + EYE_OVER_SOLES_M, z: at.z });

  /** The body as the game's host hears it: a link with nobody's wire in it. */
  const link: Link = {
    open: Promise.resolve(), rtt: 0, toldAt: Infinity, every: Infinity, // it is sent no states: it reads the world itself
    onMessage: null, onFast: null, onClose: null, sendFast() {},
    send: (msg) => hear(msg),
    close() { const gone = link.onClose; link.onClose = null; gone?.(); },
  };
  const say = (msg: Message) => link.onMessage?.(msg);

  /* ---------- what is done to it ---------- */

  function hurt(amount: number, key: string, by: string) {
    const now = performance.now();
    if (!alive || !(amount > 0) || now - roseAt < UNHURT_MS || now - (struckBy.get(key) ?? -Infinity) < APART_MS) return;
    struckBy.set(key, now);
    health -= amount;
    const w = wounds.get(by) ?? { n: 0, hurt: 0 };
    wounds.set(by, { n: w.n + 1, hurt: w.hurt + amount });
    hurtAt = now;
    hurts = (hurts + 1) & 255;
    if (health > 0) return;
    health = 0;
    alive = false;
    fellAt = now;
    deeds.fallen += 1;
    order = { do: 'stop' };
    tell(`you fell to ${by}, and rise by the Hearth in five seconds`);
  }
  const mobOf = (n: unknown) => mobsQuery.entities.find((e) => e.id === n);
  const kind = (e?: Mob) => (e && MOB_TYPES[e.type]?.displayName) || 'a monster';
  function hear(m: Message) {
    const now = performance.now();
    if (m.t === 'ping' && m.i !== undefined && m.i !== id && !shuns.has(m.i) && isPlace(m.p)) { tell(`player ${m.i} points at (${Math.round(m.p[0])}, ${Math.round(m.p[2])})`); return; }
    if (m.t === 'strike' && m.to === id && isNumber(m.d) && isPlace(m.p)) { if (Math.hypot(at.x - m.p[0], at.z - m.p[2]) <= 6) hurt(m.d, `mob:${m.id}`, kind(mobOf(m.id))); }
    else if (m.t === 'arrow' && Math.hypot(m.p[0] - at.x, m.p[2] - at.z) < 40) {
      const shot = arrowLaunch([...m.p], [...m.q]);
      if (shot && arrows.length < 40) arrows.push(makeArrow(arrowsMade += 1, shot, Vector3, { damage: m.d, owner: m.o, speed: m.v }));
    } else if (m.t === 'hazard' && marks.length < 40) { const due = now + (m.w ?? 900); marks.push({ m, due, until: due + (m.l ?? 0) }); }
  }
  function burns(now: number) {
    for (let i = marks.length - 1; i >= 0; i--) {
      const { m, due, until } = marks[i], [x, y, z] = m.p as [number, number, number], r = isNumber(m.r) ? m.r : 2.5;
      if (now < due) continue;
      const from = isPlace(m.f) ? m.f : m.p as [number, number, number], along = Math.max(0, Math.min(1, ((at.x - from[0]) * (x - from[0]) + (at.z - from[2]) * (z - from[2])) / (Math.hypot(x - from[0], z - from[2]) ** 2 || 1)));
      const off = m.k === 'line' ? Math.hypot(at.x - from[0] - (x - from[0]) * along, at.z - from[2] - (z - from[2]) * along) : Math.hypot(at.x - x, at.z - z);
      const first = isNumber(m.d) ? m.d : 0;
      if (off <= r && Math.abs(at.y - y) < 2) hurt(now - due < 200 ? first : isNumber(m.b) ? m.b : first * 0.3, `${String(m.k)}:${String(m.o)}`, kind(mobOf(m.o)));
      if (now >= until) marks.splice(i, 1);
    }
  }

  /* ---------- what it does ---------- */

  /** The floor in the middle of a stride: not the lintel of a door that it has to stoop for a little on a slope. */
  const between = (p: Point) => [p.y + STEP_UP, p.y].map((from) => land.floor(p.x, p.z, from, 1.8)).find((y) => y !== null && Number.isFinite(y) && y - p.y <= STEP_UP);

  /** Everybody who is a person, those too who want to see nothing of it: it is told nothing of them, and keeps away from them like from anybody. */
  const everybody = () => friends.filter((f) => f.seen && f.alive && !f.agent && f.id !== id);
  /** Those who did not ask for company. */
  const alone = () => everybody().filter((f) => !invites(f));
  const byHearth = (p: Flat) => flat(p, HEARTH_BRAZIER) < HEARTH_M;
  /** Off it goes, some `m` metres, to where it is farthest from `them` and near no person. */
  function stepAway(them: readonly Flat[], m: number) {
    const to = Array.from({ length: 16 }, (_, i) => ({ x: at.x + Math.cos(i * Math.PI / 8) * m, z: at.z + Math.sin(i * Math.PI / 8) * m }))
      .filter((p) => { const top = land.top(p.x, p.z); return top !== null && top > SEA_LEVEL && Math.abs(top - at.y) < m / 2 && !alone().some((f) => flat(f, p) < AWAY_M); })
      .map((p) => ({ p, d: Math.min(...them.map((o) => flat(o, p))) })).sort((a, b) => b.d - a.d)[0]?.p;
    if (!to) return;
    order = { do: 'away', ...to };
    since = performance.now();
    way = [];
    stuck = 0;
  }
  function minds(dt: number, now: number) {
    for (const f of alone()) {
      const k = keyOf(f.id), near = flat(f, at) < BESIDE_M && !byHearth(at), ms = (beside.get(k) ?? 0) + (near ? (now - walkedAt < 3000 || flat(f, at) < AWAY_M ? dt * 1000 : 0) : -dt * 1000 * FORGIVEN);
      if (ms > 0) beside.set(k, Math.min(BESIDE_MS, ms)); else beside.delete(k);
      if (ms >= BESIDE_MS) wary.add(k); else if (ms < WELL_MS) wary.delete(k);
      if (order.do === 'stop' && wary.has(k) && flat(f, at) < AWAY_M && !byHearth(at)) { tell(`you were beside somebody for long enough who asked for no company, so you step away: stay farther than ${BESIDE_M} m from them`); stepAway([f], BESIDE_M + 2); }
    }
    manners.at = now;
  }
  /** Why it does not go to `goal`, or null. */
  function rude(goal: Flat): string | null {
    const near = alone();
    if (near.some((f) => wary.has(keyOf(f.id)) && flat(f, goal) < BESIDE_M && !byHearth(goal))) return `you have been beside somebody there for long enough, and they asked for no company: go elsewhere, farther than ${BESIDE_M} m from them`;
    if (near.some((f) => flat(f, goal) < NOT_TO_M) && !byHearth(goal) && mobsQuery.entities.some((e) => e.health > 0 && isHostile(e) && e.isAggro && e.prey === id && flat(e.position, at) < CHASED_M)) return 'monsters are after you: do not lead them to people. Fight them first, or go another way';
    return null;
  }

  /** Whether a step goes nearer to somebody than is kind, who asked for no company: `more` metres farther off than it has to be, for a way that is still to be walked. */
  function bars(more = 0) {
    const them = alone(), fights = order.do === 'fight';
    return (from: Flat, to: Flat) => them.some((f) => flat(f, to) < (fights || byHearth(to) ? ALOOF_IN_A_FIGHT_M : ALOOF_M) + more && flat(f, to) < flat(f, from));
  }
  /** A stride toward `goal`, round what stands in the way, and round people. True once it is within `near`. */
  function walk(goal: Flat, near: number, dt: number, now: number): boolean {
    if (flat(at, goal) <= near) { way = []; return true; }
    if (!way.length || !wayGoal || flat(wayGoal, goal) > 2 || now - wayAt > 4000) {
      if (wayGoal && flat(wayGoal, goal) > 6) stuck = 0;
      if (now - wayAt < 250 * 2 ** stuck || !maySearch()) return false; // none was found: it waits longer each time
      wayGoal = { ...goal };
      wayAt = now;
      way = wayTo(land, at, goal, Math.max(0, near - 0.7), bars(0.6));
      stuck = way.length ? 0 : stuck + 1;
    }
    let left = PACE_MPS * dt;
    const close = bars();
    while (left > 0 && way.length) {
      const next = way[0], d = flat(at, next);
      if (d > 0.01) yaw = Math.atan2(at.x - next.x, at.z - next.z);
      const y = stepTo(land, Math.floor(next.x), Math.floor(next.z), at.y);
      if (y === null) { way = []; break; } // somebody built there meanwhile
      const k = Math.min(1, left / Math.max(d, 1e-6)), to = { x: at.x + (next.x - at.x) * k, z: at.z + (next.z - at.z) * k };
      // Past a person at arm's length it does not go: it looks for a way round them, and waits till they are gone by.
      if (close(at, to)) { way = []; barredAt ||= now; if (now - barredAt > 3000) { barredAt = 0; over(IN_THE_WAY); } return false; }
      barredAt = 0;
      walkedAt = now;
      Object.assign(at, to);
      at.y = k === 1 ? y : between(at) ?? at.y;
      left -= d;
      if (k === 1) way.shift(); else break;
    }
    return false;
  }
  const people = () => everybody().filter((f) => !shuns.has(f.id));
  /** Whether a person who is well is at it with that monster, by day: at night all who come for the Hearth are everybody's. */
  const theirs = (e: Mob) => isDayAtUnit(S().gameTime) && everybody().some((f) => e.prey === f.id && f.health > 0.4 && !invites(f) && flat(f, e.position) < 6);
  const over = (what: string) => { tell(what); order = { do: 'stop' }; way = []; };
  const foe = (n?: number) => (n !== undefined ? mobOf(n) : mobsQuery.entities.filter((e) => e.health > 0 && isHostile(e) && flat(e.position, from) < FIGHTS_M && !theirs(e)).sort((a, b) => flat(a.position, at) - flat(b.position, at))[0]);

  const keepFound = (key: string) => { deeds.found.push(key); if (deeds.found.length > MOST_FOUND) deeds.found.shift(); };
  /** Night and day, and what lies where it walks. */
  function notice(now: number) {
    if (now - lookedAt < 500) return;
    lookedAt = now;
    const night = !isDayAtUnit(S().gameTime);
    if (dark !== null && night !== dark) {
      if (night) tell('night falls, and monsters come for the Hearth');
      else if (!S().hearthLit || !(S().hearthFlame > 0)) tell('day breaks, and the Hearth is out');
      else if (fromDusk && watch.by * 2 > watch.looks && watch.did) { deeds.nights += 1; tell('day breaks and the Hearth burns: you kept it through the night'); }
      else tell(`day breaks and the Hearth burns, kept by others: a night counts for you when you spend most of it within ${KEEPS_M} m of the Hearth and strike what comes for it`);
      Object.assign(watch, { looks: 0, by: 0, did: 0 });
      fromDusk = night;
    }
    dark = night;
    const captain = night ? mobOf(S().siege?.captainId) : undefined;
    if (captain && captain.health > 0 && led !== captain.id) { led = captain.id; tell(`their captain has come, a ${kind(captain)}, monster ${captain.id}, at (${Math.round(captain.position.x)}, ${Math.round(captain.position.z)}): when it falls the others give up`); }
    const burns = S().hearthLit ? S().hearthFlame : 0;
    if (night && flame !== null && burns < flame) tell(burns > 0 ? `the Hearth's flame sank to ${Math.round(burns * 100)} of 100: monsters stand at the fire, strike those first` : 'the Hearth went out: `relight` lights it again');
    flame = burns;
    if (night) { watch.looks += 1; if (flat(at, HEARTH_BRAZIER) <= KEEPS_M) watch.by += 1; }
    const place = nearestLandmark(at.x, at.z, 1), key = place && `${place.cx}_${place.cz}`;
    if (key && place.dist <= FOUND_M && !deeds.found.includes(key)) {
      keepFound(key);
      deeds.places += 1;
      tell(`you found an old ${landmarkStanding(place).kind} at (${place.worldX}, ${place.worldZ}): a lantern within ${FOUND_M} m of it lights it again. It is your ${nth(deeds.places)}`);
    }
  }
  /** The nearest old places it has not been to. */
  let told: { x: number; z: number; count: number; to: object[] } | null = null;
  function places() {
    if (told && told.count === deeds.places + (deeds.lit ?? 0) && flat(told, at) < 8) return told.to;
    const skip = new Set(deeds.found), to: object[] = [];
    while (to.length < PLACES) {
      const p = nearestLandmark(at.x, at.z, PLACES_CHUNKS, (key) => skip.has(key));
      if (!p) break;
      skip.add(`${p.cx}_${p.cz}`);
      to.push({ kind: landmarkStanding(p).kind, x: p.worldX, z: p.worldZ, away: Math.round(p.dist) });
    }
    // Those it found and nobody lit yet, the nearest: a lantern is all they want.
    const dark = nearestLandmark(at.x, at.z, 4, (key) => !deeds.found.includes(key) || deeds.found.includes(`*${key}`));
    if (dark) to.push({ kind: landmarkStanding(dark).kind, x: dark.worldX, z: dark.worldZ, away: Math.round(dark.dist), lit: false });
    told = { x: at.x, z: at.z, count: deeds.places + (deeds.lit ?? 0), to };
    return to;
  }

  /** What stands on the straight line from it to `goal`, for whoever asks why there is no way. */
  function blockAt(goal: Flat) {
    const n = Math.ceil(flat(at, goal) * 2), most = Math.min(n, 80); // the way itself was looked for no farther
    let y = at.y;
    for (let i = 1; i <= most; i++) {
      const x = at.x + (goal.x - at.x) * i / n, z = at.z + (goal.z - at.z) * i / n, next = stepTo(land, Math.floor(x), Math.floor(z), y), here = `at (${Math.floor(x)}, ${Math.floor(z)})`;
      if (next !== null) { y = next; continue; }
      const low = [y + STEP_UP, y].map((from) => land.floor(x, z, from, 0.5, 6)).find((f) => f !== null && Number.isFinite(f) && f - y <= STEP_UP);
      if (low !== undefined && low !== null && low !== land.floor(x, z, y, 1.8, 6) && low >= SEA_LEVEL - 1) return `the opening ${here} is too low for you: make it three blocks high`;
      const top = land.top(x, z) ?? y;
      if (top < SEA_LEVEL - 0.7) return `deep water ${here}: the sea is at y ${SEA_LEVEL}, and you do not swim`;
      return top > y ? `something too high to step on stands ${here}` : `it goes down too far ${here}`;
    }
    return 'go nearer in shorter walks';
  }
  function act(dt: number, now: number) {
    if (order.do === 'stop') return;
    if (now - since > ERRAND_MS) { over(`you stopped to ${order.do}: a minute is over`); return; }
    if (stuck > 4) { over(wayGoal && wayTo(land, at, wayGoal).length ? IN_THE_WAY : `you found no way there${wayGoal ? `: ${blockAt(wayGoal)}` : ''}`); wayGoal = null; return; }
    if (order.do === 'go') { const to = order, no = rude(to), near = alone().some((f) => flat(f, to) < ALOOF_M) ? ALOOF_M + 1.5 : 1.2; if (no) { over(no); return; } if (walk(order, near, dt, now)) over(near > 2 ? 'you are there, as near as is kind to who stands there' : 'you are there'); return; }
    if (order.do === 'away') { if (now - since > AWAY_MS || stuck > 1 || walk(order, 1.5, dt, now)) { order = { do: 'stop' }; way = []; } return; }
    if (order.do === 'follow') {
      const { player } = order, f = friends.find((o) => o.id === player && o.seen && !shuns.has(o.id));
      if (!f) over('that player is gone'); else if (!f.agent && !invites(f)) over('they no longer ask for company: leave them be'); else { walk(f, BEHIND_M, dt, now); }
      return;
    }
    if (order.do === 'relight' && S().hearthFlame > 0) { over(`the Hearth burns, at ${Math.round(S().hearthFlame * 100)} of 100: there is nothing to do till it is out`); return; }
    if (order.do === 'relight') { if (walk(HEARTH_BRAZIER, 9, dt, now)) { say({ t: 'act', n: 'night.relight', a: null }); watch.did += 1; over(S().hearthFlame > 0 ? 'the Hearth burns again' : 'the Hearth would not take: try once more'); } return; }
    if (order.do === 'fight') {
      const e = foe(order.monster);
      if (!e || !(e.health > 0)) { over(order.monster === undefined ? `nothing to fight within ${FIGHTS_M} m of where you began` : 'it is down'); return; }
      if (hale && health < HEALTH * WORN) { over(`you broke off at ${Math.round(health / HEALTH * 100)} of your 100 health, and step out of the pack: it mends after ${MENDS_AFTER_MS / 1000} s without a blow. \`go\` farther if they come after you, or \`fight\` again to go on`); stepAway(mobsQuery.entities.filter((m) => m.health > 0 && isHostile(m) && flat(m.position, at) < OUT_M).map((m) => m.position), OUT_M); return; }
      if (!isHostile(e)) { over('it means no harm: leave it be'); return; }
      if (theirs(e)) { over('a person is fighting that one and is well: leave it to them, unless they show `help`'); return; }
      const near = flat(at, e.position) <= REACH_M;
      if (!near) { walk(e.position, REACH_M - 0.5, dt, now); return; }
      yaw = Math.atan2(at.x - e.position.x, at.z - e.position.z);
      if (now - blowAt < BLOW_MS) return;
      blowAt = now;
      swings = (swings + 1) & 255;
      if (!blowLands(land.floor, at, at.y, e.position, feetOf(e))) { if ((walled += 1) > 3) { walled = 0; over('something stands between you and it: your blows do not reach'); } return; }
      walled = 0;
      watch.did += 1;
      const leads = S().siege?.captainId === e.id;
      const d = Math.max(0.1, flat(at, e.position));
      say({ t: 'hit', id: e.id, d: BLOW, y: 'physical', o: true, k: [(e.position.x - at.x) / d * 4, (e.position.z - at.z) / d * 4], s: 200, w: false, l: null });
      if (!(e.health > 0)) { deeds.felled += 1; downed.set(kind(e), (downed.get(kind(e)) ?? 0) + 1); if (leads) tell('their captain is down: the others give up, and day comes'); }
    }
  }

  /** A lantern stands by an old place: from now on it is one that somebody lit. */
  function light() {
    const place = nearestLandmark(at.x, at.z, 1), key = place && `*${place.cx}_${place.cz}`;
    if (!key || place.dist > FOUND_M + HAND_M || deeds.found.includes(key)) return;
    keepFound(key);
    deeds.lit = (deeds.lit ?? 0) + 1;
    tell(`the old ${landmarkStanding(place).kind} has a light again, the ${nth(deeds.lit)} that you lit`);
  }
  /** The first free cell of each column round it, at its own height: what a block would stand on, under a roof too. */
  function survey() {
    const x0 = Math.floor(at.x) - SURVEY_M, z0 = Math.floor(at.z) - SURVEY_M, n = 2 * SURVEY_M + 1;
    const free = (x: number, z: number) => { const y = land.floor(x + 0.5, z + 0.5, at.y + 1.25, 0.1, 40); return Math.round(y !== null && Number.isFinite(y) ? y : land.top(x + 0.5, z + 0.5) ?? 0); };
    return { x: x0, z: z0, rows: Array.from({ length: n }, (_, j) => Array.from({ length: n }, (__, i) => free(x0 + i, z0 + j))), how: 'rows go south from z, numbers in a row go east from x: each is the y of the lowest free cell there' };
  }

  /** Cells it changes now, those within its hand; why others were not. */
  function change(cells: { x: number; y: number; z: number; to: number }[]) {
    const asked: CellEntry[] = [], named = new Set<string>(), whys: Record<string, [number, number, number][] | number> = {}, no = (w: string, ...cell: [number, number, number]) => { const all = whys[w] ??= []; if (typeof all === 'object') all.push(cell); };
    for (const { x, y, z, to } of cells.slice(0, CELLS)) {
      const key = `${x}_${y}_${z}`;
      if (!cellKeyParts(key)) no('no such cell', x, y, z);
      else if (named.has(key)) no('named twice', x, y, z);
      else if (isCommon(x, z)) no(`nobody builds or digs within ${VILLAGE_M} m of the Hearth, or on the four ways out of the village (${WAY_SIDE_M} m either side of x = 0 and of z = 0, out to ${WAY_M} m)`, x, y, z);
      else if (isWhole(x, y, z) && blocks.at(key) === undefined) no(`nobody digs into the land within ${WHOLE_M} m of the Hearth`, x, y, z);
      else if (Math.hypot(x + 0.5 - at.x, y - at.y, z + 0.5 - at.z) > HAND_M) no(`farther than ${HAND_M} m from you`, x, y, z);
      else if (to > 0 && Math.abs(x + 0.5 - at.x) < 0.9 && Math.abs(z + 0.5 - at.z) < 0.9 && y > at.y - 1 && y < at.y + 1.8) no('you stand there: step aside', x, y, z);
      else { named.add(key); asked.push([key, to]); }
    }
    const fresh = asked.filter(([k, v]) => blocks.at(k) !== v), there = asked.length - fresh.length;
    if (asked.length) { swings = (swings + 1) & 255; say({ t: 'dig', c: asked }); }
    const done = asked.filter(([k, v]) => blocks.at(k) === v).length;
    if (cells[0]?.to > 0) deeds.built += Math.max(0, done - there);
    for (const [k, v] of asked) {
      if (blocks.at(k) === v) continue;
      const [x, y, z] = cellKeyParts(k)!, of = whose(k);
      no(of && of !== 'mine' ? 'somebody else built that' : friends.some((f) => f.seen && f.id !== id && Math.hypot(x + 0.5 - f.x, z + 0.5 - f.z) < (f.agent ? 2.5 : AWAY_M) && !shuns.has(f.id)) ? `a player is too near: ${AWAY_M} m from a person, and 2.5 m from an agent`
        : why?.(k) ?? 'the land would not take it', x, y, z);
    }
    if (fresh.some(([k, v]) => v === BLOCK_ID.lantern && blocks.at(k) === v)) light();
    if (cells.length > CELLS) whys[`more than ${CELLS} at once`] = cells.length - CELLS;
    return { done, ...(Object.keys(whys).length && { not: whys }), ...(asked.some(([k, v]) => !!v && loose(k)) && { note: 'this stands outside your own ground, and others may clear it away: build close to your house to keep it' }) };
  }

  const said = (now: number) => {
    seq = (seq + 1) & 0xffff;
    const e = eye();
    link.onFast?.(encodeState({ seq, time: now, origin: e, mobs: [], players: [{ id, ...e, yaw, pitch: 0, flags: (alive ? P.alive : 0) | P.grounded | P.playing, health: health / HEALTH, swings, step: swings % 3, guard: 0, casts: 0, spell: 0, hurts, deck: null }] }));
  };

  return {
    link,
    /** It stands in the world, as number `n` there. */
    enter(n: number, place: Point) {
      id = n;
      Object.assign(at, place);
      at.y = land.top(at.x, at.z) ?? at.y;
      say({ t: 'here' });
      say({ t: 'look', w: 'Iron Sword', l: 1, b: null, h: n % 3, c: lookCode({ ...AS_THEY_CAME, cloth: (n * 5) % 16 + 1, hair: (n * 7) % 16 + 1, skin: (n * 3) % 10 + 1 }) }); // no two alike
    },
    tick(dt: number, now: number) {
      if (!alive && now - fellAt > RISES_MS) {
        alive = true;
        health = HEALTH;
        roseAt = now;
        Object.assign(at, byTheFire(land));
        tell('you rose by the Hearth, well again: nothing hurts you for three seconds');
      }
      if (alive) {
        for (const { arrow } of stepEnemyProjectiles(arrows, dt, eye(), null)) hurt(arrow.damage, arrow.key, 'an arrow');
        burns(now);
        if (now - hurtAt > MENDS_AFTER_MS) health = Math.min(HEALTH, health + MENDS_A_S * dt);
        minds(dt, now);
        act(dt, now);
        notice(now);
      }
      if (now - saidAt >= SAYS_MS) { saidAt = now; said(now); }
    },
    /** Take up `o`; what came of it, where that is known at once. */
    take(o: Order): object {
      if (!alive) return { error: 'you are down: you rise in a few seconds' };
      if ((o.do === 'say' || o.do === 'point') && alone().some((f) => wary.has(keyOf(f.id)) && flat(f, at) < BESIDE_M && !byHearth(at))) return { error: `you were beside somebody here for long enough, and they asked for no company: go farther than ${BESIDE_M} m from them` };
      if (o.do === 'say') { if (!EMOTE_KINDS.includes(o.sign as EmoteKind)) return { error: `one of: ${EMOTE_KINDS.join(', ')}` }; if (performance.now() - signedAt < SIGNS_MS) return { error: 'you showed one a moment ago: people need time to look' }; signedAt = performance.now(); say({ t: 'emote', k: o.sign }); return { said: o.sign }; }
      if (o.do === 'build') { const cells = o.cells.map(({ x, y, z, block }) => ({ x, y, z, to: (BUILDS as readonly string[]).includes(block) ? BLOCK_ID[block as VoxelName] : 0 })); const odd = o.cells.find((_, i) => !cells[i].to); return odd ? { error: `there is no block ${JSON.stringify(odd.block.slice(0, 20))}, and nothing was built. A block is one of: ${BUILDS.join(', ')}` } : change(cells); }
      if (o.do === 'survey') return survey();
      if (o.do === 'point') { if (flat(at, o) > SEES_M) return { error: `no farther than ${SEES_M} m from you` }; if (performance.now() - pointedAt < POINTS_MS) return { error: 'you pointed a moment ago: people need time to look' }; pointedAt = performance.now(); say({ t: 'ping', p: [o.x, (land.top(o.x, o.z) ?? at.y) + 0.5, o.z] }); return { pointed: { x: o.x, z: o.z } }; }
      if (o.do === 'dig') return change(o.cells.map((c) => ({ ...c, to: 0 })));
      if (o.do === 'follow' && o.player === id) return { error: 'that is you' };
      if (o.do === 'follow' && !friends.some((f) => f.id === o.player && f.seen && !shuns.has(f.id))) return { error: 'no such player here' };
      if (o.do === 'follow' && !friends.some((f) => f.id === o.player && (f.agent || invites(f)))) return { error: 'follow only who shows `follow`, `help` or `ready`, or another agent: nobody else asked for company' };
      if (o.do === 'fight' && o.monster !== undefined && !((mobOf(o.monster)?.health ?? 0) > 0)) return { error: `no monster ${o.monster} is here, or not any more` };
      const no = o.do === 'go' ? rude(o) : null;
      if (no) return { error: no };
      order = o;
      since = performance.now();
      from = { x: at.x, z: at.z };
      hale = health >= HEALTH * WORN;
      way = [];
      if (stuck > 4) stuck = 4;
      return { started: o.do };
    },
    shun(player: number, on: boolean) { if (on) shuns.add(player); else shuns.delete(player); },
    /** Whether it has nothing left to do. */
    idle: () => order.do === 'stop',
    /** The world as it stands round it: numbers and the game's own words, never a word that a player chose. */
    look() {
      blocks.settle();
      const { gameTime, nightCount, hearthLit, hearthFlame } = S();
      const near = (p: Flat) => flat(p, at) <= SEES_M, away = (p: Flat) => Math.round(flat(p, at));
      const built: { of: string; block: string; cells: [number, number, number][] }[] = [];
      let n = 0;
      // By columns, the nearest first: a world holds tens of thousands of cells, and everybody in it waits for this.
      for (const [dx, dz] of ROUND) {
        const x = Math.floor(at.x) + dx, z = Math.floor(at.z) + dz;
        for (const [y, v] of land.changedAt(x, z)) if (v > 0 && Math.hypot(x - at.x, y - at.y, z - at.z) <= BUILT_M && n < MOST_BUILT) {
          const block = NAMES.get(v) ?? 'other', of = whose(`${x}_${y}_${z}`), heap = built.find((b) => b.block === block && b.of === of) ?? built[built.push({ of, block, cells: [] }) - 1];
          heap.cells.push([x, y, z]);
          n += 1;
        }
        if (n >= MOST_BUILT) break;
      }
      const now = JSON.stringify(built), same = n > 0 && now === showed;
      showed = now;
      const ground: Record<string, number> = { here: height(at.y) };
      for (const [k, dx, dz] of [['north', 0, -8], ['east', 8, 0], ['south', 0, 8], ['west', -8, 0]] as const) ground[k] = height(land.top(at.x + dx, at.z + dz) ?? 0);
      const hits = [...wounds].map(([by, { n: k, hurt: h }]) => `${by} hit you ${k === 1 ? 'once' : `${k} times`}: ${Math.round((h / HEALTH) * 100)} of your 100 health`);
      wounds.clear();
      const felled = [...downed].map(([what, k]) => `you felled ${k === 1 ? `a ${what}` : `${k}: ${what}`}`);
      downed.clear();
      const happened = [came, ...felled, ...hits, ...news].filter(Boolean);
      came = '';
      news.length = 0;
      const all = people().sort((a, b) => flat(a, at) - flat(b, at)), far = all[0] && !near(all[0]) ? all[0] : null;
      return {
        you: { player: id, x: round(at.x), y: round(at.y), z: round(at.z), health: Math.round((health / HEALTH) * 100), alive, doing: order.do },
        happened,
        time: { night: !isDayAtUnit(gameTime), turnsIn: Math.round((HALF_CYCLE_UNITS - (gameTime % HALF_CYCLE_UNITS)) / GAME_UNITS_PER_SECOND), nights: nightCount, heldInARow: S().nightsHeld },
        hearth: { x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z, away: away(HEARTH_BRAZIER), lit: hearthLit && hearthFlame > 0, flame: Math.round(hearthFlame * 100) },
        ground,
        places: places(),
        players: friends.filter((f) => f.seen && f.id !== id && !shuns.has(f.id) && near(f)).map((f) => ({ player: f.id, name: nameText(f.name), agent: !!f.agent, x: round(f.x), z: round(f.z), away: away(f), health: Math.round(f.health * 100), alive: f.alive, ...(f.emote && performance.now() - f.emote.at < 15_000 && { sign: f.emote.kind }) })).sort((a, b) => a.away - b.away),
        ...(far && { nearestPerson: { x: Math.round(far.x / 10) * 10, z: Math.round(far.z / 10) * 10, away: away(far) } }),
        monsters: mobsQuery.entities.filter((e) => e.health > 0 && near(e.position) && (isHostile(e) || flat(e.position, at) < HERD_M)).map((e) => ({ monster: e.id, kind: kind(e), hostile: isHostile(e), ...(e.id === S().siege?.captainId && { captain: true }), x: round(e.position.x), z: round(e.position.z), away: away(e.position), health: Math.round((e.health / e.maxHealth) * 100), afterYou: !!e.isAggro && e.prey === id })).sort((a, b) => a.away - b.away).slice(0, 20),
        built: same ? 'as you were told last' : built,
      };
    },
    /** What it did since it came in, for whoever sent it. */
    story() {
      const did = (k: 'nights' | 'felled' | 'fallen' | 'built' | 'places' | 'lit') => (deeds[k] ?? 0) - (began[k] ?? 0), some = (n: number, one: string, many: string) => (n > 0 ? [`${n} ${n === 1 ? one : many}`] : []);
      const all = [...some(did('places'), 'old place found', 'old places found'), ...some(did('lit'), 'of them lit again', 'of them lit again'), ...some(did('felled'), 'monster felled', 'monsters felled'), ...some(did('built'), 'block laid', 'blocks laid'), ...some(did('nights'), 'night kept by the Hearth', 'nights kept by the Hearth'), ...some(did('fallen'), 'fall', 'falls')];
      return `${Math.max(1, Math.round((performance.now() - cameAt) / 60_000))} min here: ${all.join(', ') || 'a look round'}`;
    },
    at: () => ({ ...at }),
    deeds: (): Deeds => ({ ...deeds, found: [...deeds.found] }),
  };
}
export type AgentBody = ReturnType<typeof makeBody>;
