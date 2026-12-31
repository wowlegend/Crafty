// villageLife.ts: the village's small animals, four hens and a cat, and what each is about. By the clock of the world, so friends see the
// same hen at the same place: a slot of time and a number of its own say where it means to be and what it does there. A player changes that:
// hens run from who comes at them, and the cat, awake, comes to whoever stands still near it. Plain records moved each frame; no mobs, since
// nothing hunts them, counts them or saves them.
import type { Flat } from '../types/place.ts';
import { clearBetween, nearestRoom, wayBetween } from '../world/villageGround.ts';

export type HenClip = 'peck' | 'scratch' | 'preen' | 'roost';
export type CatClip = 'sit' | 'groom' | 'sleep';
type Clip = HenClip | CatClip;

export interface Animal {
  readonly kind: 'hen' | 'cat';
  readonly id: number;
  placed: boolean;
  x: number; y: number; z: number; yaw: number;
  /** Its pace, metres a second. */
  v: number;
  /** The move its body plays where it stands, and since when on the world's clock (ms), as the body reads it (render/CharacterBody.tsx). */
  plays: Clip | null; playsFrom: number;
  /** Until when it is glad of a hand, on the same clock. */
  happyUntil: number;
  /** What it means to do next once it has let go of what it did. */
  next: Clip | null; between: number;
  way: Flat[]; goal: Flat | null;
  /** Seconds it still runs, and since it last took fright. */
  scared: number; calm: number;
  /** The cat's: the one it has come to, how long it stays, and how long it wants nobody. */
  with: number | string | null; stays: number; bored: number;
}
const make = (kind: Animal['kind'], id: number): Animal => ({ kind, id, placed: false, x: 0, y: NaN, z: 0, yaw: 0, v: 0, plays: null, playsFrom: 0, happyUntil: 0, next: null, between: 0,
  way: [], goal: null, scared: 0, calm: 99, with: null, stays: 0, bored: 0 });

export const HENS = 4;
export const makeAnimals = (): Animal[] => [...Array.from({ length: HENS }, (_, i) => make('hen', i)), make('cat', HENS)];

/** A draw from 0 to 1 that is the same on every screen. */
const draw = (a: number, b: number, salt: number): number => {
  let h = Math.imul(a ^ (salt * 0x9e3779b1), 0x85ebca6b) ^ Math.imul(b + 0x51ed, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Where the hens feed, one ground after another: paving and trodden earth, for grass would hide them. And where each spends the night, by the
 *  family's door. @internal */
export const GROUNDS: readonly Flat[] = [{ x: 4.9, z: 1.3 }, { x: 0.5, z: 8.7 }, { x: -4.2, z: 0.6 }, { x: 0.2, z: 5.2 }, { x: 8.2, z: 1.6 }];
const GROUND_S = 95, HEN_SLOT_S = 9;
/** @internal */
export const ROOSTS: readonly (Flat & { yaw: number })[] = [{ x: 9.0, z: 3.0, yaw: -1.7 }, { x: 9.05, z: 3.55, yaw: -1.3 }, { x: 9.05, z: 2.45, yaw: -1.9 }, { x: 9.0, z: 1.9, yaw: -1.5 }];

interface Stop { at: Flat; yaw: number; does: readonly (readonly [Clip, number])[] }
/** The cat's day, stop by stop: its place, which way it looks, and what it does there, each for so many seconds. @internal */
export const CAT_DAY: readonly Stop[] = [
  { at: { x: 1.9, z: -2.0 }, yaw: -2.2, does: [['groom', 9], ['sleep', 64]] },   // by the Hearth
  { at: { x: -8.7, z: -4.3 }, yaw: -2.2, does: [['sit', 26]] },                  // before Bram's counter, in case something falls off it
  { at: { x: -3.0, z: 3.1 }, yaw: 0.4, does: [['sit', 12], ['groom', 18], ['sit', 9]] },  // by the well
  { at: { x: 9.6, z: -5.2 }, yaw: 2.4, does: [['groom', 9], ['sleep', 48]] },    // in the warmth of the forge
  { at: { x: 1.7, z: 6.2 }, yaw: 0.8, does: [['sit', 14], ['groom', 13]] },      // among the flowers
];
/** Seconds each stop is given for getting there. */
const WALK_S = 17;
const CAT_ROUND = CAT_DAY.reduce((s, x) => s + WALK_S + x.does.reduce((n, [, t]) => n + t, 0), 0);
const FIRESIDE = CAT_DAY[0];
/** Where the cat waits out a fight: the far side of the lodge's step. @internal */
export const REFUGE: Flat = { x: -7.1, z: 5.3 };

export interface Person extends Flat { id: number | string; alive?: boolean }
interface Seen { x: number; z: number; mps: number; still: number }
const seen = new Map<number | string, Seen>();

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const SCARE_M = 1.05, SCARE_MOST_S = 0.38;
const COMES_FROM_M = 6.5, STILL_S = 1.5;
/** Between two moves it stands up, or its body would jump from one into the other. */
const BETWEEN_S = 0.45;
/** How near her beak a hen that is after somebody stands, how fast she comes, and how often she gets them, a second. */
const PECK_M = 0.62, HUNT_MPS = 4.7, PECKS = 0.9;

export interface Now {
  /** The world's clock as the leader has it, seconds: where each means to be. This page's own, ms: what the bodies' moves are read on. */
  t: number; wnow: number; dt: number;
  isDay: boolean;
  /** Monsters are at the Hearth. */
  alarm: boolean;
  people: readonly Person[];
  /** The neighbours on their errands: a hen steps out of their way, and the cat has them already. */
  passers?: readonly Person[];
  /** Hears what they do. */
  heard?: (what: 'cluck' | 'squawk' | 'mew' | 'peck', a: Animal) => void;
  /** Whom the hens have had enough of, while they have (pets/villageAnimals.ts vex). */
  after?: Person['id'] | null;
  /** Where Odo scatters their grain now (pets/familyLife.ts). */
  grain?: Flat | null;
}

/** What each player does, by where they were: how fast they go, and how long they have stood. */
function watch(people: readonly Person[], dt: number) {
  if (seen.size > 96) seen.clear(); // who has gone home
  for (const p of people) {
    const s = seen.get(p.id);
    if (!s) { seen.set(p.id, { x: p.x, z: p.z, mps: 0, still: 0 }); continue; }
    s.mps += (Math.min(12, Math.hypot(p.x - s.x, p.z - s.z) / dt) - s.mps) * Math.min(1, dt * 8);
    s.still = s.mps < 0.4 ? s.still + dt : 0;
    s.x = p.x; s.z = p.z;
  }
}

interface Wish { at: Flat; yaw: number | null; does: Clip | null; run?: boolean; trot?: boolean }

/** One hen after somebody: at their heels, on a side of her own. */
function hunt(a: Animal, p: Person): Wish {
  const turn = (a.id / HENS) * Math.PI * 2 + 0.6, at = { x: p.x + Math.sin(turn) * PECK_M, z: p.z + Math.cos(turn) * PECK_M };
  return { at: a.plays === 'peck' && Math.hypot(a.x - p.x, a.z - p.z) < PECK_M + 0.35 ? a : at, yaw: Math.atan2(p.x - a.x, p.z - a.z), does: 'peck', run: true };
}

function henWish(a: Animal, n: Now): Wish {
  if (!n.isDay) { const r = ROOSTS[a.id % ROOSTS.length]; return { at: r, yaw: r.yaw, does: 'roost' }; }
  if (n.grain) { // all of them, and each on her own side of him
    const turn = (a.id / HENS) * Math.PI * 2 + 0.4 + 0.5 * draw(a.id, Math.floor(n.t / 14), 1), r = 0.95 + 0.4 * draw(a.id, Math.floor(n.t / 14), 2), at = { x: n.grain.x + Math.sin(turn) * r, z: n.grain.z + Math.cos(turn) * r };
    return { at, yaw: Math.atan2(n.grain.x - at.x, n.grain.z - at.z), does: 'peck', trot: true };
  }
  const own = n.t + a.id * 31.7, slot = Math.floor(own / HEN_SLOT_S), ground = Math.floor((n.t + a.id * 5.3) / GROUND_S);
  const g = GROUNDS[(ground + Math.floor(draw(Math.floor(ground / GROUNDS.length), 0, 7) * GROUNDS.length)) % GROUNDS.length];
  // Each keeps to a side of the ground of its own, so two seldom peck at one grain. One place serves two slots or so.
  const spot = Math.floor(slot / 2), turn = (a.id / HENS) * Math.PI * 2 + draw(ground, 1, 3) * 6.3 + (draw(a.id, spot, 1) - 0.5) * 1.5, r = 0.6 + 1.7 * draw(a.id, spot, 2);
  const u = draw(a.id, slot, 4), does: Clip | null = u < 0.46 ? 'peck' : u < 0.7 ? 'scratch' : u < 0.84 ? 'preen' : null;
  return { at: { x: g.x + Math.sin(turn) * r, z: g.z + Math.cos(turn) * r }, yaw: null, does };
}

function catWish(a: Animal, n: Now): Wish {
  if (n.alarm) return { at: REFUGE, yaw: 1.4, does: 'sit', run: true };
  if (!n.isDay) return { at: FIRESIDE.at, yaw: FIRESIDE.yaw, does: 'sleep' };
  let at = ((n.t % CAT_ROUND) + CAT_ROUND) % CAT_ROUND;
  for (const s of CAT_DAY) {
    const walk = WALK_S;
    let long = walk;
    for (const [, d] of s.does) long += d;
    if (at < long) {
      at -= walk;
      let does: Clip = s.does[0][0];
      for (const [clip, d] of s.does) { if (at < 0) break; does = clip; at -= d; }
      return { at: s.at, yaw: s.yaw, does };
    }
    at -= long;
  }
  return { at: FIRESIDE.at, yaw: FIRESIDE.yaw, does: 'sleep' };
}

const personOf = (n: Now, id: Animal['with']) => (id === null ? null : n.people.find((p) => p.id === id && p.alive !== false) ?? null);

/** The cat's mind about people: whom it goes to, and when it has had enough. */
function catCompany(a: Animal, n: Now, wish: Wish): Wish {
  a.bored = Math.max(0, a.bored - n.dt);
  let p = personOf(n, a.with);
  const glad = a.happyUntil > n.wnow;
  if (p) {
    a.stays -= n.dt;
    // It follows nobody who walks on.
    const gone = (seen.get(p.id)?.mps ?? 0) > 1.2 && !glad, far = Math.hypot(p.x - a.x, p.z - a.z) > COMES_FROM_M + 1;
    if (n.alarm || gone || far || (a.stays <= 0 && !glad)) { a.with = null; a.bored = gone ? 6 : 38; p = null; }
  } else if (!n.alarm && a.bored === 0 && a.plays !== 'sleep' && !(wish.does === 'sleep' && !n.isDay)) {
    let best = COMES_FROM_M;
    for (const q of n.people) {
      const d = Math.hypot(q.x - a.x, q.z - a.z);
      if (q.alive !== false && d < best && (seen.get(q.id)?.still ?? 0) > STILL_S && clearBetween(a, q)) { best = d; p = q; }
    }
    if (p) { a.with = p.id; a.stays = 22; n.heard?.('mew', a); }
  }
  if (!p) return wish;
  const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz) || 1, near = 0.95;
  // Where it stops it stays, unless they walk on.
  const at = d < near + 0.45 ? { x: a.x, z: a.z } : { x: p.x + (dx / d) * near, z: p.z + (dz / d) * near };
  return { at, yaw: Math.atan2(-dx, -dz), does: 'sit', run: d > 3.5 };
}

/** Whether somebody comes at a hen: it bolts from who runs at it further off than from who walks up. */
function frightens(a: Animal, n: Now): Person | null {
  let who: Person | null = null as Person | null, worst = 0;
  const judge = (p: Person) => {
    if (p.alive === false) return;
    const mps = seen.get(p.id)?.mps ?? 0, d = Math.hypot(p.x - a.x, p.z - a.z), reach = SCARE_M + Math.min(3, Math.max(0, mps - 1) * SCARE_MOST_S);
    if (d < reach && reach - d > worst && (d < 0.6 || mps > 0.6)) { worst = reach - d; who = p; }
  };
  n.people.forEach(judge);
  n.passers?.forEach(judge);
  return who;
}

function bolt(a: Animal, away: Flat, n: Pick<Now, 't'>) {
  const salt = Math.floor(n.t * 2), side = (draw(a.id, salt, 5) - 0.5) * 1.5, far = 3 + 2.4 * draw(a.id, salt, 6);
  let best: Flat | null = null, most = -1;
  // Of a few ways off, the one that gets it furthest from them: a corner is no place to run to.
  for (const turn of [0, 0.8, -0.8, 1.7, -1.7]) {
    const h = Math.atan2(a.x - away.x, a.z - away.z) + side + turn, to = nearestRoom(a.x + Math.sin(h) * far, a.z + Math.cos(h) * far);
    const got = Math.hypot(to.x - away.x, to.z - away.z) - Math.abs(turn) * 0.7 - (clearBetween(a, to) ? 0 : 2);
    if (got > most) { most = got; best = to; }
  }
  a.scared = 2.6;
  a.calm = 0;
  if (best) { a.goal = best; a.way = wayBetween(a, best); }
}

/** A blade that comes a hen's way, from `from` along `dir` (flat, a metre long), `reach` metres: she is always a feather quicker. Those it would have met. */
export function dodge(all: readonly Animal[], from: Flat, dir: Flat, reach: number, n: Pick<Now, 't'>): Animal[] {
  return all.filter((a) => {
    const dx = a.x - from.x, dz = a.z - from.z, d = Math.hypot(dx, dz);
    if (a.kind !== 'hen' || !a.placed || d > reach || (d > 0.5 && (dx * dir.x + dz * dir.z) / d < 0.6)) return false;
    bolt(a, from, n);
    return true;
  });
}

/** One frame of all of them. `dt` in world seconds, above 0. */
export function stepAnimals(all: readonly Animal[], n: Now): void {
  if (!(n.dt > 0)) return;
  watch(n.people, n.dt);
  if (n.passers) watch(n.passers, n.dt);
  for (const a of all) stepOne(a, n);
}

function stepOne(a: Animal, n: Now) {
  const { dt } = n, hen = a.kind === 'hen';
  let wish = hen ? henWish(a, n) : catWish(a, n);
  if (!a.placed) {
    const at = nearestRoom(wish.at.x, wish.at.z);
    Object.assign(a, { ...at, y: NaN, placed: true, yaw: wish.yaw ?? draw(a.id, 1, 9) * 6.3, v: 0, way: [], goal: at, plays: wish.does, playsFrom: n.wnow - 1000 * draw(a.id, 2, 9), scared: 0, with: null });
  }
  a.calm += dt;
  if (hen) {
    a.scared = Math.max(0, a.scared - dt);
    const foe = n.after == null || n.alarm || !n.isDay ? null : personOf(n, n.after);
    if (foe) {
      a.scared = 0; a.calm = 9;
      wish = hunt(a, foe);
      // By the clock and not by the frame.
      if (a.plays === 'peck' && Math.hypot(a.x - foe.x, a.z - foe.z) < PECK_M + 0.5 && Math.floor((n.t + a.id * 0.27) * PECKS) !== Math.floor((n.t - dt + a.id * 0.27) * PECKS)) n.heard?.('peck', a);
    }
    const who = !foe && a.calm > 0.5 ? frightens(a, n) : null;
    if (who) { if (a.scared === 0) n.heard?.('squawk', a); bolt(a, who, n); }
    // Nobody stands where it means to go back to, or it feeds where it is.
    if (foe) { /* at them */ } else if (a.scared > 0) wish = { at: a.goal ?? a, yaw: null, does: null, run: true };
    else if (n.people.some((p) => p.alive !== false && Math.hypot(p.x - wish.at.x, p.z - wish.at.z) < 1.7)) wish = { ...wish, at: a.way.length ? a.goal! : a, yaw: null };
  } else wish = catCompany(a, n, wish);

  const glad = a.happyUntil > n.wnow;
  // A new place to go: laid once, and again only when it has moved.
  if (!a.goal || Math.hypot(wish.at.x - a.goal.x, wish.at.z - a.goal.z) > 0.3) {
    a.goal = { x: wish.at.x, z: wish.at.z };
    a.way = Math.hypot(a.x - wish.at.x, a.z - wish.at.z) > 0.3 ? wayBetween(a, wish.at) : [];
  }
  let face = wish.yaw, want = 0;
  const rising = a.plays !== null || a.between > 0; // it gets up before it goes
  if (a.way.length && !glad) {
    let left = Math.hypot(a.way[0].x - a.x, a.way[0].z - a.z);
    if (left < 0.12) { a.way.shift(); left = a.way.length ? Math.hypot(a.way[0].x - a.x, a.way[0].z - a.z) : 0; }
    if (a.way.length) {
      const to = a.way[0];
      face = Math.atan2(to.x - a.x, to.z - a.z);
      const off = Math.abs(wrap(face - a.yaw)), last = a.way.length === 1 ? left : Infinity;
      const pace = hen ? (a.scared > 0 ? 2.6 : wish.run ? HUNT_MPS : wish.trot ? 1.5 : 0.46) : wish.run ? 2.5 : 0.86;
      if ((!rising || a.scared > 0) && off < (a.v > 0.3 ? 2 : 0.7)) want = Math.min(pace * (1 - 0.45 * Math.min(1, off)), 0.12 + last * 2.2);
      // It never swings past the point it goes to.
      const step = Math.min(left, a.v * dt);
      a.x += ((to.x - a.x) / (left || 1)) * step;
      a.z += ((to.z - a.z) / (left || 1)) * step;
    }
  }
  a.v += Math.max(-7 * dt, Math.min((a.scared > 0 || (hen && wish.run) ? 14 : 4) * dt, want - a.v));
  if (!a.way.length) a.v = 0;
  if (face !== null && !(glad && a.v === 0)) {
    const off = wrap(face - a.yaw), most = (a.scared > 0 || (hen && wish.run) ? 12 : hen ? 5 : 4.2) * dt;
    if (a.v > 0 || Math.abs(off) > (a.plays ? 0.5 : 0.06)) a.yaw += Math.max(-most, Math.min(most, off * Math.min(1, dt * 9)));
  }

  const does = a.way.length || (hen && a.calm < 3.4) ? null : wish.does;
  if (a.between > 0) { a.between -= dt; if (a.between <= 0) { a.between = 0; a.plays = a.next; a.playsFrom = n.wnow; a.next = null; if (hen && a.plays && a.plays !== 'roost' && draw(a.id, Math.floor(n.t), 8) < 0.4) n.heard?.('cluck', a); } else a.next = does; }
  else if (does !== a.plays) {
    // A seated cat goes from its sitting to its washing as it is.
    if (a.kind === 'cat' && does && a.plays && does !== 'sleep' && a.plays !== 'sleep') { a.plays = does; a.playsFrom = n.wnow; }
    else { a.next = does; a.plays = null; a.between = BETWEEN_S; }
  }
}
/** @internal */
export const forgetPeople = () => seen.clear();
