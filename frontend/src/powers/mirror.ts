// mirror.ts: what a player's powers and weapons put on stage is put on every friend's stage too. Whatever makes a thing (a spell, a rune, the
// Heart) puts it where it always does (stage.ts, fields.ts, arms/), and here it is read off, told, and stood up again as a friend's: seen
// and heard, and harming nothing, since the blow and what a body holds are told by the page that dealt it (net/mobSync.ts, net/holdSync.ts).
// A record is a list of whole numbers, its places in tenths of a metre from the message's own origin, so that a fight stays small.
import { GameMethods } from '../GameMethods.ts';
import { CRATE_WEAPONS } from '../game/weapons.ts';
import { CRATES_MADE } from '../game/crates.ts';
import * as THREE from 'three';
import { mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { circling, flights as thrown, pictures as armsPictures, show as armsShow, type PictureKind } from '../arms/armsWorld.ts';
import { sky, startCataclysm, type CataclysmKind } from '../arms/cataclysm.ts';
import { freezeSea } from '../arms/iceWalk.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { thud } from '../fight/thuds.ts';
import { FLASH } from '../missions/sunstone.ts';
import { flashSeen, ringSeen, theirFlash } from '../missions/thrown.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Force } from '../fight/types.ts';
import { worldNow } from '../game/worldClock.ts';
import type { PlayerId } from '../net/messages.ts';
import { mayFlash, mayShake, maySound } from '../net/gentle.ts';
import { me, players } from '../net/players.ts';
import type { Point, Triple } from '../types/place.ts';
import { bladeHolds, bladeLit, BORN } from './caster.ts';
import { CAST, TINTS, elementOf, type Cast, type Element, type Tint } from './elements.ts';
import { holes, idols, mantle, orbs, pillars, shades, shade, twisters, type Shade } from './fields.ts';
import { BONDS, type Bond } from './bonds.ts';
import { coat } from './bondDeeds.ts';
import { build } from './build.ts';
import { great } from './runes/steel.ts';
import { NOTE, VOICES } from './notes.ts';
import { hand, held, spikes } from './spells.ts';
import { asides, flights, later, lay, patches, pictures, show, stage, stand, STANDS_MS, WAKING, type Flight, type Mirrored, type Picture } from './stage.ts';
import { goesOff, pounds, sound } from './weight.ts';
import { left, LEFTS, makeSmall } from './wonders.ts';

export type Note = readonly number[];
/** What one page tells of a moment: the notes, and the place theirs are counted from, in whole metres. */
export interface Told { o: Triple; a: Note[] }

const PICTURES = ['bolt', 'ring', 'flash', 'burst', 'steam', 'shards', 'splash', 'implode', 'arrive', 'depart', 'crescent', 'spike', 'grow', 'motes'] as const satisfies readonly Picture['kind'][];
const FLIGHTS = ['ball', 'spear', 'star', 'crescent', 'rock', 'seed', 'beast', 'wheel'] as const satisfies readonly Flight['kind'][];
const ACTS = ['stand', 'strike', 'cast', 'leap'] as const satisfies readonly Shade['act'][];
const SKIES = ['burning', 'frozen', 'conductive', 'resonant'] as const satisfies readonly CataclysmKind[];
const ARMS = ['burst', 'nova', 'quake', 'whirl', 'flash', 'gust', 'thrust'] as const satisfies readonly PictureKind[];
/** An orb of stone, among those that circle a player. */
const STONE = 9;

/** No friend within this sees any of it. */
const SEEN_M = 110;
/** Notes a second, and how many may come at once: past it the smallest are left out. */
const PER_S = 150, AT_ONCE = 50;
const ROOM = { left: AT_ONCE, at: 0 };

/** What a friend holds or wears, which has no place of its own but theirs. */
export interface Worn {
  held: { el: Cast; own: boolean; from: number; rock: boolean; mob: number } | null;
  mantle: { el: Cast; until: number; n: number } | null;
  orbs: { el: Cast; rock: boolean; since: number }[];
  great: { el: Tint; at: number; side: 1 | -1; dir: THREE.Vector3; reach: number; over: number } | null;
  /** What the blade in their hand is alight with, how brightly, and since when. */
  lit: { el: Cast; glow: number; since: number } | null;
  /** The bonds awake in them, and the element they have caught (bondDeeds.ts coat). */
  bonds: readonly Bond[];
  coat: Cast | null;
  /** When their Heart woke, by performance.now, which a friend's body lives by (net/ui/friendLife.ts); 0 if none did here. */
  wokeAt: number;
}
export const theirs = new Map<PlayerId, Worn>();

const _at = { body: new THREE.Vector3(), hand: new THREE.Vector3(), dir: new THREE.Vector3() };
const _side = new THREE.Vector3();
/** Where a friend's body and hand are and the way they look, as they are drawn here; null once they are gone. */
export function bearer(id: PlayerId): typeof _at | null {
  const p = players().find((q) => q.id === id && !q.self) as ({ x: number; y: number; z: number; alive: boolean; yaw?: number; pitch?: number }) | undefined;
  if (!p?.alive) return null;
  const yaw = p.yaw ?? 0, up = p.pitch ?? 0;
  _at.dir.set(-Math.sin(yaw) * Math.cos(up), Math.sin(up), -Math.cos(yaw) * Math.cos(up));
  _side.set(Math.cos(yaw), 0, -Math.sin(yaw));
  _at.body.set(p.x, p.y - EYE_HEIGHT_M, p.z);
  _at.hand.set(p.x, p.y - 0.26, p.z).addScaledVector(_at.dir, 0.7).addScaledVector(_side, -0.34);
  return _at;
}

// ---- told

const said = { held: '', worn: '', great: 0, lit: 0, blades: 0, bonds: '0' };
const ten = (v: number) => Math.round(v * 10), hundred = (v: number) => Math.round(v * 100);
const tint = (el: Tint) => TINTS.indexOf(el);

/** Everything new since it was last asked, for friends' pages; null when there is nothing, or nobody near to see it. */
export function tells(): Told | null {
  const m = me();
  asides.open = players().some((p) => !p.self && Math.hypot(p.x - m.x, p.z - m.z) < SEEN_M);
  if (!asides.open) { asides.list.length = 0; return null; }
  const now = worldNow(), o: Triple = [Math.round(m.x), Math.round(m.y), Math.round(m.z)];
  const p = (at: Point) => [ten(at.x - o[0]), ten(at.y - o[1]), ten(at.z - o[2])];
  /** The notes, each with how much it would be missed. */
  const out: [weight: number, note: number[]][] = [];
  const each = <T extends Mirrored>(list: readonly T[], note: (it: T) => [number, number[]] | null) => {
    for (const it of list) {
      if (it.told || it.theirs !== undefined) continue;
      it.told = true;
      const n = note(it);
      if (n) out.push(n);
    }
  };

  each(spikes, (s) => [90, [NOTE.spike, ...p(s), hundred(s.yaw), ten(s.h), ten((s.until - now) / 1000)]]);
  each(pillars, (s) => [90, [NOTE.pillar, tint(s.el), ...p(s), ten((s.until - now) / 1000), s.n]]);
  each(holes, (h) => [90, [NOTE.hole, ...p(h), ten(h.r), ten((h.until - now) / 1000), h.end ? 1 : 0]]);
  each(twisters, (w) => [90, [NOTE.twister, CAST.indexOf(w.el), ...p(w), ten((w.until - now) / 1000)]]);
  each(idols, (d) => [90, [NOTE.idol, tint(d.el), ...p(d), ten((d.until - now) / 1000), d.n]]);
  each(left, (l) => [60, [NOTE.left, LEFTS.indexOf(l.kind), ...p(l), Math.round((l.until - now) / 10), ten(l.size), Number(l.on?.id) || 0, hundred(l.dx ?? 0), hundred(l.dz ?? 0)]]);
  each(shades, (s) => [60, [NOTE.shade, ACTS.indexOf(s.act), tint(s.el), ...p(s), hundred(s.yaw), hundred((s.until - now) / 1000)]]);
  each(sky, (c) => [90, [NOTE.sky, SKIES.indexOf(c.kind), ...p(c)]]);
  each(thrown, (f) => [80, [NOTE.thrown, f.kind === 'axe' ? 0 : 1, ...p(f), hundred(f.dx), hundred(f.dz), ten(f.reach), ten(f.speed), ten(f.width), f.giant ? 1 : 0]]);
  each(flights, (f) => (f.by === 'friend' ? null : [80, [NOTE.flight, FLIGHTS.indexOf(f.kind), tint(f.el), ...p(f), ten(f.vx), ten(f.vy), ten(f.vz), Math.round((f.life - (now - f.born)) / 10), ten(f.r), ten(f.size), hundred(f.tilt ?? 0)]]));
  each(pictures, (s) => (s.kind === 'grow' || (s.kind === 'motes' && s.r < 1) ? null
    : [s.kind === 'bolt' ? 40 : 4 * s.r, [NOTE.picture, PICTURES.indexOf(s.kind), tint(s.el), ...p(s), Math.round(s.life / 10), ten(s.r),
      ...(s.tx === undefined ? [] : s.kind === 'crescent' ? [ten(s.tx), ten(s.ty!), ten(s.tz!)] : [ten(s.tx - s.x), ten(s.ty! - s.y), ten(s.tz! - s.z)])]]));
  each(armsPictures, (s) => {
    const [x, y, z] = s.kind === 'gust' || s.kind === 'thrust' ? [hundred(s.dx), 0, hundred(s.dz)] : [0, 0, 0];
    return [30, [NOTE.arms, ARMS.indexOf(s.kind), ...p(s), Math.round(s.life / 10), 'r' in s ? ten(s.r) : 0, 'color' in s ? parseInt(s.color.slice(1), 16) || 0 : 0, x, y, z, 'bare' in s && s.bare ? (s.hot ? 2 : 1) : 0]];
  });
  // What lies on the ground is told again when it was fed, as a stream of fire feeds it.
  for (const f of patches) if (f.theirs === undefined && f.until - (f.toldTill ?? -Infinity) > (f.toldTill ? 1500 : 0)) { f.toldTill = f.until; out.push([50, [NOTE.patch, tint(f.el), ...p(f), ten(f.r), ten((f.until - now) / 1000)]]); }
  for (const a of asides.list) out.push(asideOf(a, p));
  asides.list.length = 0;

  const h = held.el ? [NOTE.held, CAST.indexOf(held.el) + 1, held.own ? 1 : 0, hand.rock ? 1 : 0, Number(hand.mob?.id ?? hand.wants?.id) || 0] : [NOTE.held, 0];
  if (String(h) !== said.held) { said.held = String(h); out.push([99, h]); }
  const worn = [mantle.el ? CAST.indexOf(mantle.el) + 1 : 0, mantle.n, ...orbs.map((b) => (b.rock ? STONE : CAST.indexOf(b.el)))], key = `${worn} ${mantle.el ? mantle.until : 0}`;
  if (key !== said.worn) { said.worn = key; out.push([99, [NOTE.worn, mantle.el ? ten((mantle.until - now) / 1000) : 0, ...worn]]); }
  // A weapon that was made with an element only glows with it; one that a spell has lit burns.
  const lit = bladeHolds(), alight = lit ? CAST.indexOf(lit) + 1 : 0, born = lit && !bladeLit() ? 1 : 0;
  if (alight * 2 + born !== said.lit) { said.lit = alight * 2 + born; out.push([99, [NOTE.lit, alight, born]]); }
  const { n: turning, wide } = circling.own, blades = wide ? -turning : turning;
  if (blades !== said.blades) { said.blades = blades; out.push([99, [NOTE.blades, turning, wide ? 1 : 0]]); }
  const mask = build.bonds.reduce((m, b) => m | (1 << BONDS.indexOf(b)), 0), caught = coat.el ? CAST.indexOf(coat.el) + 1 : 0, sworn = caught ? `${mask},${caught}` : `${mask}`;
  if (sworn !== said.bonds) { said.bonds = sworn; out.push([99, [NOTE.bonds, mask, caught]]); }
  if (great.el && great.at !== said.great) { said.great = great.at; out.push([99, [NOTE.great, tint(great.el), great.side, hundred(great.dir.x), hundred(great.dir.y), hundred(great.dir.z), ten(great.reach), ten(great.over)]]); }

  ROOM.left = Math.min(AT_ONCE, ROOM.left + Math.max(0, now - ROOM.at) / 1000 * PER_S);
  ROOM.at = now;
  if (!out.length) return null;
  if (out.length > ROOM.left) out.sort((a, b) => b[0] - a[0]).length = Math.max(0, Math.floor(ROOM.left));
  ROOM.left -= out.length;
  return out.length ? { o, a: out.map(([, n]) => n) } : null;
}
function asideOf(a: Note, p: (at: Point) => number[]): [number, number[]] {
  const at = (i: number) => p({ x: a[i], y: a[i + 1], z: a[i + 2] });
  switch (a[0]) {
    case NOTE.sea: return [70, [NOTE.sea, ...p({ x: a[1], y: 0, z: a[2] }), ten(a[3])]];
    case NOTE.sound: return [12, [NOTE.sound, a[1], ...at(2), ten(a[5]), Math.round(a[6])]];
    case NOTE.toll: return [85, [NOTE.toll, ...at(1)]];
    case NOTE.flash: return [85, [NOTE.flash, ...at(1), hundred(a[4]), hundred(a[5]), hundred(a[6])]];
    case NOTE.small: return [85, [...a]];
    case NOTE.crate: return [85, [NOTE.crate, ...at(1), hundred(a[4]), a[5], a[6], a[7]]];
    case NOTE.goesOff: return [45, [NOTE.goesOff, a[1], ...at(2), ten(a[5])]];
    default: return [35, [NOTE.pounds, a[1], ...at(2)]];
  }
}
/** Everything that stands and is worn is told again, for a friend who has just come. */
export function tellAgain() {
  for (const list of [spikes, pillars, holes, idols, twisters] as Mirrored[][]) for (const it of list) it.told = false;
  for (const f of patches) delete f.toldTill;
  said.held = said.worn = said.bonds = '';
  said.lit = -1;
  said.blades = NaN;
}

// ---- and shown

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pick = <T>(list: readonly T[], i: number): T => { const it = list[i]; if (it === undefined) throw RangeError(); return it; };
const isElement = (el: Tint): el is Element => elementOf(el) !== null;
/** The most of one thing a note may ask for, so that a page of another build, or a wrong one, fills nobody's sky. */
const REACH_M = 16, LASTS_MS = 20000, THRONG = 70, FAR_M = 250;
/** What is over in a moment: with nobody looking at this page it would all be kept for the moment they are back. */
const PASSES: ReadonlySet<number> = new Set([NOTE.picture, NOTE.flight, NOTE.shade, NOTE.left, NOTE.sky, NOTE.arms, NOTE.thrown, NOTE.sound, NOTE.goesOff, NOTE.pounds, NOTE.toll, NOTE.flash, NOTE.crate]);
/** As `stand`, but one that stands there already only lasts on: it was told again for somebody new. */
function standOnce<T extends Mirrored & Point & { until: number }>(list: T[], most: number, it: T) {
  const old = list.find((s) => s.theirs === it.theirs && Math.hypot(s.x - it.x, s.y - it.y, s.z - it.z) < 0.15);
  if (old) old.until = it.until; else stand(list, most, it);
}

/** A friend's Toll or flash is heard where it was made, and shakes this player's view less than theirs, the less the further off. */
function heard(name: 'toll' | 'sunFlash', at: Point, shakes: number) {
  const s = useGameStore.getState(), m = me();
  if (maySound()) s.playSpatialSound?.(name, [at.x, at.y, at.z], 1, 40);
  const near = 1 - Math.hypot(at.x - m.x, at.y - m.y, at.z - m.z) / 24;
  if (near > 0 && mayShake()) s.triggerCameraShake?.(shakes * near * 0.45);
}

/** Stand up what friend `id` told. */
export function shows(id: PlayerId, { o, a }: Told) {
  const seen = !me().away;
  asTheirs(() => { for (const n of a) if (seen || !PASSES.has(n[0])) ifSense(() => showOne(id, o, n)); });
}
/** A note that makes no sense is nothing, now or when its turn comes: any page can send one, and what is thrown in a frame takes the frame with it. */
function ifSense(act: () => void) { try { act(); } catch (err) { if (!(err instanceof RangeError)) throw err; } }
function asTheirs(act: () => void) {
  const was = { ...stage };
  Object.assign(stage, { hush: true, theirs: true });
  try { act(); } finally { Object.assign(stage, was); }
}
/** What is called down on a place comes no oftener than this, whoever calls; the next waits its turn, and no more than so many wait. */
/** The longest anything flies: a hound of the Hunt (bondDeeds.ts). */
const FLIES_MS = 6000;
const SKY_MS = 500, SKIES_WAIT = 3;
let skyAt = -Infinity;
function callsDown(id: PlayerId, kind: CataclysmKind, at: Point) {
  if (sky.filter((c) => c.theirs !== undefined).length >= SKIES.length) return;
  const now = worldNow(), wait = Math.max(0, Math.min(skyAt, now + SKY_MS * (SKIES_WAIT + 1)) - now);
  if (wait > SKY_MS * SKIES_WAIT) return;
  skyAt = now + wait + SKY_MS;
  if (!wait) startCataclysm(kind, at, id);
  else later(wait, () => { if (players().some((q) => q.id === id)) asTheirs(() => { startCataclysm(kind, at, id); }); });
}
function showOne(id: PlayerId, o: Triple, n: Note) {
  const now = worldNow();
  const off = (i: number) => { const m = pick(n, i) / 10; if (Math.abs(m) > FAR_M) throw RangeError(); return m; };
  const p = (i: number): Point => ({ x: o[0] + off(i), y: o[1] + off(i + 1), z: o[2] + off(i + 2) });
  const num = (i: number, per: number, lo: number, hi: number) => within(pick(n, i) / per, lo, hi);
  const till = (i: number) => now + within(pick(n, i) * 100, 0, LASTS_MS);
  const stands = (i: number) => Math.max(till(i), now + STANDS_MS);
  const mark = { theirs: id, told: true };
  switch (n[0]) {
    case NOTE.picture: {
      if (n[1] === PICTURES.indexOf('arrive') && n[6] * 10 === WAKING.ms && n[7] === ten(WAKING.m)) wearer(id).wokeAt = performance.now();
      if (pictures.length > THRONG) return;
      const kind = pick(PICTURES, n[1]), at = p(3), to = n.length > 10 ? { x: off(8), y: off(9), z: off(10) } : undefined;
      show(kind, pick(TINTS, n[2]), at, num(6, 0.1, 50, 5000), num(7, 10, 0, REACH_M), to && kind !== 'crescent' ? { x: at.x + to.x, y: at.y + to.y, z: at.z + to.z } : to);
      return;
    }
    case NOTE.flight:
      if (flights.length > THRONG) return;
      flights.push({ kind: pick(FLIGHTS, n[1]), el: pick(TINTS, n[2]), ...p(3), vx: num(6, 10, -80, 80), vy: num(7, 10, -80, 80), vz: num(8, 10, -80, 80), born: now, life: num(9, 0.1, 0, FLIES_MS), r: num(10, 10, 0.1, 6), size: num(11, 10, 0.1, 6), tilt: num(12, 100, -7, 7), hit: new Set(), worth: 0, by: 'friend', ...mark });
      return;
    case NOTE.patch: { const el = pick(TINTS, n[1]); if (isElement(el)) lay(el, p(2), num(5, 10, 0.2, 6), stands(6) - now, 'friend', id); return; }
    case NOTE.pillar: standOnce(pillars, 6, { el: pick(TINTS, n[1]), ...p(2), from: now, until: stands(5), next: Infinity, n: num(6, 1, 1, 3), seed: Math.random(), ...mark }); return;
    case NOTE.hole: standOnce(holes, 4, { ...p(1), r: num(4, 10, 0.5, REACH_M), from: now, until: stands(5), power: 0, end: n[6] ? 1 : 0, seed: Math.random(), ...mark }); return;
    case NOTE.shade: Object.assign(shade({ act: pick(ACTS, n[1]), el: pick(TINTS, n[2]), ...p(3), yaw: num(6, 100, -7, 7), ms: num(7, 0.1, 300, 5000), theirs: id }), mark); return;
    case NOTE.idol: { const el = pick(CAST, n[1]); standOnce(idols, 1, { el, ...p(2), from: now, until: stands(5), next: Infinity, n: num(6, 1, 1, 3), ...mark }); return; }
    case NOTE.left: {
      const on = n[7] ? mobsQuery.entities.find((e) => e.id === n[7]) : undefined, kind = pick(LEFTS, n[1]);
      if ((kind === 'bubble' || kind === 'bomb') && !on) return; // whoever it is on is not here
      stand(left, 40, { kind, ...p(2), from: now, until: now + num(5, 0.1, 100, 6000), size: num(6, 10, 0.3, 4), seed: Math.random(), on, dx: num(8, 100, -1, 1), dz: num(9, 100, -1, 1), ...mark });
      return;
    }
    case NOTE.small: {
      const e = mobsQuery.entities.find((m) => m.id === n[1]), by = bearer(id)?.body;
      if (e && by && Math.hypot(e.position.x - by.x, e.position.z - by.z) < REACH_M) makeSmall(e, num(2, 0.01, 0, 12000));
      return;
    }
    case NOTE.crate: GameMethods.friendCrate?.(id, p(1), num(4, 100, -7, 7), num(5, 1, 1, 5), pick(CRATE_WEAPONS, n[6]), n[7] === undefined ? 'oak' : pick(CRATES_MADE, n[7])); return; // a page of the week before says nothing of its place
    case NOTE.twister: standOnce(twisters, 2, { el: pick(CAST, n[1]), ...p(2), from: now, until: stands(5), next: Infinity, vx: 0, vz: 0, seed: Math.random(), ...mark }); return;
    case NOTE.spike: standOnce(spikes, 26, { ...p(1), yaw: num(4, 100, -7, 7), h: num(5, 10, 0.3, 4), from: now, until: stands(6), seed: Math.random(), ...mark }); return;
    case NOTE.sea: { const at = p(1); freezeSea(at.x, at.z, num(4, 10, 1, REACH_M)); return; }
    case NOTE.sky: callsDown(id, pick(SKIES, n[1]), p(2)); return;
    case NOTE.arms: {
      if (armsPictures.length > 36) return;
      const kind = pick(ARMS, n[1]), at = p(2), r = num(6, 10, 0, REACH_M), color = `#${within(pick(n, 7), 0, 0xffffff).toString(16).padStart(6, '0')}`, way = { dx: num(8, 100, -1, 1), dz: num(10, 100, -1, 1) };
      armsShow(kind, num(5, 0.1, 50, 3000), { ...at, seed: Math.random(), r, color, ...way, bare: n[11] > 0 });
      if (kind === 'quake' && n[11] && mayShake()) thud({ at, weight: 2, rolls: Math.min(9, r / 0.7), hot: n[11] === 2 });
      return;
    }
    case NOTE.thrown: {
      if (thrown.filter((f) => f.theirs === id).length > 3) return;
      const who = players().find((q) => q.id === id);
      thrown.push({ kind: n[1] ? 'wave' : 'axe', ...p(2), dx: num(5, 100, -1, 1), dz: num(6, 100, -1, 1), reach: num(7, 10, 0, 40), speed: num(8, 10, 1, 80), width: num(9, 10, 0.1, 6), giant: !!n[10], weapon: who?.weapon, gone: 0, back: false, hit: new Set(), spin: 0, onHit() {}, ...mark });
      return;
    }
    case NOTE.sound: sound(pick(VOICES, n[1]), p(2), num(5, 10, 0.2, 3), num(6, 1, 5, 80)); return;
    case NOTE.goesOff: goesOff(pick(TINTS, n[1]), num(5, 10, 1, 3), p(2)); return;
    case NOTE.toll: { const at = p(1); ringSeen(at, now); heard('toll', at, 1.2); return; }
    case NOTE.flash: { const at = p(1), dir = new THREE.Vector3(num(4, 100, -1, 1), num(5, 100, -1, 1), num(6, 100, -1, 1)); if (dir.lengthSq() < 0.5 || !mayFlash(at, FLASH.reach)) return; flashSeen(theirFlash, at, dir.normalize(), now); heard('sunFlash', at, 0.6); return; }
    case NOTE.pounds: pounds(p(2), num(1, 1, 1, 5) as Force); return;
  }
  wearer(id);
  // Put on and off again without end it would flicker: what was told too soon after the last waits, and the last word stands.
  const key = `${id} ${n[0]}`, was = worn.get(key);
  if (was && now - was.at < WORN_MS) {
    if (!was.next) later(WORN_MS - (now - was.at), () => { const { next } = was; was.next = null; if (next && theirs.has(id)) { was.at = worldNow(); ifSense(() => wear(id, next, now)); } });
    was.next = n;
    return;
  }
  if (was) was.next = null; // what still waits is older than this
  worn.set(key, { at: now, next: null });
  wear(id, n, now);
}
function wearer(id: PlayerId): Worn {
  let w = theirs.get(id);
  if (!w) theirs.set(id, w = { held: null, mantle: null, orbs: [], great: null, lit: null, bonds: [], coat: null, wokeAt: 0 });
  return w;
}
/** When each friend last changed each thing they hold or wear, on the world's clock, and what they have changed it to since. */
const worn = new Map<string, { at: number; next: Note | null }>();
const WORN_MS = 360;
function wear(id: PlayerId, n: Note, told: number) {
  const now = worldNow(), w = theirs.get(id)!;
  const num = (i: number, per: number, lo: number, hi: number) => within(pick(n, i) / per, lo, hi);
  const till = (i: number) => told + within(pick(n, i) * 100, 0, LASTS_MS);
  switch (n[0]) {
    case NOTE.held: {
      const el = n[1] ? pick(CAST, n[1] - 1) : null;
      w.held = el && { el, own: !!n[2], rock: !!n[3], mob: pick(n, 4), from: w.held?.el === el ? w.held.from : now };
      return;
    }
    case NOTE.lit: {
      const el = n[1] ? pick(CAST, n[1] - 1) : null;
      w.lit = el && { el, glow: n[2] ? BORN : 1, since: w.lit?.el === el ? w.lit.since : now };
      return;
    }
    case NOTE.worn:
      w.mantle = n[2] ? { el: pick(CAST, n[2] - 1), until: till(1), n: num(3, 1, 1, 3) } : null;
      w.orbs = n.slice(4, 14).map((k, i) => { const was = w.orbs[i], rock = k === STONE, el = rock ? 'void' : pick(CAST, k); return was?.el === el && was.rock === rock ? was : { el, rock, since: now }; });
      return;
    case NOTE.blades: { const many = num(1, 1, 0, 10); if (many) circling.theirs.set(id, { n: many, wide: !!n[2] }); else circling.theirs.delete(id); return; }
    case NOTE.bonds: w.bonds = BONDS.filter((_, i) => n[1] & (1 << i)); w.coat = n[2] ? pick(CAST, n[2] - 1) : null; return;
    case NOTE.great: if (mayFlash(bearer(id)?.body, num(6, 10, 1, 14))) w.great = { el: pick(TINTS, n[1]), at: now, side: n[2] < 0 ? -1 : 1, dir: new THREE.Vector3(num(3, 100, -1, 1), num(4, 100, -1, 1), num(5, 100, -1, 1)), reach: num(6, 10, 1, 14), over: num(7, 10, -2, 4) };
  }
}

/** Where the stone in a friend's hand is. */
export const stoneOf = ({ hand: h, dir }: typeof _at): Point => ({ x: h.x + dir.x * 2.9, y: h.y + dir.y * 2.9 - 0.1, z: h.z + dir.z * 2.9 });
/** The monster a friend's hand holds, where it is drawn here. */
export const inHandOf = (w: Worn): Mob | undefined => (w.held?.mob ? mobsQuery.entities.find((e) => e.id === w.held!.mob) : undefined);

/** Friend `id` left, or with none named every friend did: what they stood up goes with them. */
export function forget(id?: PlayerId) {
  for (const list of [flights, patches, spikes, pillars, holes, idols, twisters, shades, left, sky, thrown] as Mirrored[][]) {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].theirs !== undefined && (id === undefined || list[i].theirs === id)) list.splice(i, 1);
  }
  if (id === undefined) { theirs.clear(); circling.theirs.clear(); asides.open = false; asides.list.length = 0; said.held = said.worn = ''; said.lit = said.blades = 0; said.bonds = '0'; ROOM.left = AT_ONCE; ROOM.at = Infinity; } else { theirs.delete(id); circling.theirs.delete(id); }
  for (const k of worn.keys()) if (id === undefined || k.startsWith(`${id} `)) worn.delete(k);
}

// DEV-only: what stands on this page's stage of friends' and of the player's own, for tests/e2e/coop.spec.js.
if (import.meta.env.DEV) registerTestHook('readStage', (own = false) => {
  const of = (list: readonly (Mirrored & Partial<Point>)[]) => list.filter((m) => (m.theirs === undefined) === own).map(({ x, z }) => ({ x, z }));
  return { flights: of(flights), patches: of(patches), spikes: of(spikes), pillars: of(pillars), shades: of(shades), sky: of(sky), thrown: of(thrown), worn: [...theirs.values()].map((w) => [w.held?.el ?? null, w.mantle?.el ?? null, w.orbs.length]) };
});
