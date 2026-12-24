// duel.js — the friendly battle's rules, pure. A friend asks, whoever stands near may say yes, a ring of light rises round
// them, and the first to win two rounds wins. It is fought with battle hearts of its own: every player has the same, every
// kind of blow takes the same from anyone, and nobody's health, gear or coins are in it.
//
// The world's leader holds the one record (`duel` in the store, net/shared.js) and moves it with these; net/duelRun.js
// runs them.

import { isInt, isObject, isPlace } from './messages.ts';
import type { PlayerId } from './messages.ts';
import type { Player } from './players.ts';
import type { Flat, Triple } from '../types/place.ts';

export type Blow = 'light' | 'finisher' | 'heavy' | 'spell';
/** What a raised guard made of a blow: turned it away, or kept most of it out. */
export type Answer = 'parry' | 'guard';
type ById = Record<PlayerId, number>;

/** `by` asked those in `asked`, who have not answered yet; `in` said yes. */
export interface Asking { phase: 'ask'; by: PlayerId; asked: PlayerId[]; in: PlayerId[]; at?: undefined }
export interface Battle {
  phase: 'count' | 'fight' | 'over';
  in: PlayerId[];
  /** The middle of the ring. */
  at: Triple;
  wins: ById;
  hearts: ById;
  /** The round, from 1. */
  n: number;
  /** The last blow that counted; `n` numbers them. */
  hit: { n: number; by: PlayerId; to: PlayerId; k: Blow; a?: Answer } | null;
  /** Who took the last round, or the battle once it is over; null for nobody. */
  won: PlayerId | null;
  /** It is fought on the ship, whose deck is its ring: she sails, and a place in the world would not go with her. */
  aboard?: true;
  /** A real fight broke in on it. */
  off?: true;
}
export type Duel = Asking | Battle;
type Fighter = Pick<Player, 'id' | 'x' | 'z' | 'dodging' | 'yaw' | 'guard'>;
/** `aboard`: they stand on the ship. */
type Stander = Player & { aboard?: boolean };

export const RING_M = 11;
export const HEARTS = 100;
export const WINS = 2;
/** Rounds a battle may run to: two who only stand about are sent home. */
export const MAX_ROUNDS = 6;
/** How near the one who asks a friend must be to be asked, metres. */
export const ASK_M = 30;
export const ASK_MS = 20000;
export const COUNT_MS = 3500;
export const ROUND_MS = 75000;
export const OVER_MS = 7000;
/** What a blow of each kind takes, whatever made it, and how far off it may land. */
export const BLOWS: Readonly<Record<Blow, number>> = Object.freeze({ light: 9, finisher: 15, heavy: 24, spell: 12 });
const REACH: Readonly<Record<Blow, number>> = Object.freeze({ light: 7.5, finisher: 7.5, heavy: 7.5, spell: 70 });
/** What a guard lets through of the blows it holds: those of a string. A heavy and a spell go through it. */
const GUARDED = 0.25, GUARD_HOLDS: ReadonlySet<Blow> = new Set(['light', 'finisher']);
/** How far to either side of the way they face a guard reaches, radians (fight/strike.ts). */
const GUARD_ARC = 1.25;
/** One whose blow was turned away lands none for this long. */
export const OPEN_MS = 900;
/** One fighter's blows come no quicker than this: the sword's own string is slower. */
const GAP_MS = 180;
/** Outside the ring the hearts run out this fast, a second. */
const OUTSIDE_PER_S = 18;

const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const each = (ids: PlayerId[], v: number): ById => Object.fromEntries(ids.map((id) => [id, v]));

/** Ask for a battle: `by` a player, `near` the friends beside them. Null when there is nobody to ask. */
export const ask = (by: Pick<Player, 'id'>, near: readonly Pick<Player, 'id'>[]): Asking | null => (near.length ? { phase: 'ask', by: by.id, asked: near.map((p) => p.id), in: [by.id] } : null);

/** `id` answers. The battle begins once everyone asked has, if anyone said yes; null when nobody did. */
export function answer(d: Duel | null, id: PlayerId, yes: boolean, players: readonly Stander[]): Duel | null {
  if (d?.phase !== 'ask' || !d.asked.includes(id)) return d;
  const next: Asking = { ...d, asked: d.asked.filter((a) => a !== id), in: yes ? [...d.in, id] : d.in };
  return next.asked.length ? next : begin(next, players);
}

/** The ring rises in the middle of those who came. Null when they are not two. */
export function begin(d: Pick<Duel, 'in'>, players: readonly Stander[]): Battle | null {
  const who = d.in.map((id) => players.find((p) => p.id === id)).filter((p) => p !== undefined);
  if (who.length < 2) return null;
  const mid = (k: 'x' | 'y' | 'z') => who.reduce((n, p) => n + p[k], 0) / who.length;
  const ids = who.map((p) => p.id);
  return round({ in: ids, at: [mid('x'), mid('y'), mid('z')], wins: each(ids, 0), n: 0, ...(who.every((p) => p.aboard) && { aboard: true }) });
}

const round = (d: Pick<Battle, 'in' | 'at' | 'wins' | 'n' | 'aboard'>, won: PlayerId | null = null): Battle => ({ ...d, phase: 'count', n: d.n + 1, hearts: each(d.in, HEARTS), won, hit: null });
export const fight = (d: Battle): Battle => ({ ...d, phase: 'fight', won: null });

function wonBy(d: Battle, id: PlayerId | null): Battle {
  const wins = id === null ? d.wins : { ...d.wins, [id]: d.wins[id] + 1 };
  if (id !== null && wins[id] >= WINS) return { ...d, wins, phase: 'over', won: id };
  return d.n >= MAX_ROUNDS ? { ...d, wins, phase: 'over', won: null } : round({ ...d, wins }, id);
}

/** Take `n` hearts from `id`; the last one standing wins the round. */
function lose(d: Battle, id: PlayerId, n: number, hit = d.hit): Battle {
  const hearts = { ...d.hearts, [id]: Math.max(0, d.hearts[id] - n) };
  const next = { ...d, hearts, hit };
  const up = d.in.filter((p) => hearts[p] > 0);
  return up.length > 1 ? next : wonBy(next, up[0] ?? null);
}

/** What `to`'s guard makes of a blow of `kind` from `from`; null when it is down, turned the other way, or not enough. */
function answered(from: Fighter, to: Fighter, kind: Blow): Answer | null {
  if (!to.guard) return null;
  const x = from.x - to.x, z = from.z - to.z, d = Math.hypot(x, z), yaw = to.yaw ?? 0;
  if (d > 0.3 && Math.acos(Math.max(-1, Math.min(1, (-Math.sin(yaw) * x - Math.cos(yaw) * z) / d))) > GUARD_ARC) return null;
  return to.guard === 2 ? 'parry' : GUARD_HOLDS.has(kind) ? 'guard' : null;
}

const isBlow = (k: unknown): k is Blow => typeof k === 'string' && Object.hasOwn(BLOWS, k);

/** A blow of `kind` from one player to another, or the same record when it does not count. */
export function strike(d: Duel | null, from: Fighter | undefined, to: Fighter | undefined, kind: unknown, sinceLast: number): Duel | null {
  if (d?.phase !== 'fight' || !from || !to || from.id === to.id || !isBlow(kind) || !(sinceLast >= GAP_MS)) return d;
  if (!(d.hearts[from.id] > 0) || !(d.hearts[to.id] > 0) || to.dodging) return d;
  if (flat(from, to) > REACH[kind] || (!d.aboard && flat(to, { x: d.at[0], z: d.at[2] }) > RING_M + 4)) return d;
  const a = answered(from, to, kind);
  return lose(d, to.id, BLOWS[kind] * (a === 'parry' ? 0 : a === 'guard' ? GUARDED : 1), { n: (d.hit?.n ?? 0) + 1, by: from.id, to: to.id, k: kind, ...(a && { a }) });
}

/** Whether one who stands at `p` is out of the ring, which on the ship is her deck. */
export const isOut = (d: Pick<Battle, 'at' | 'aboard'>, p: Flat & { aboard?: boolean }) => (d.aboard ? !p.aboard : flat(p, { x: d.at[0], z: d.at[2] }) > RING_M);

/** Whoever is outside the ring pays for each second of it. */
export function outside(d: Battle, players: readonly Stander[], dt: number): Battle {
  let next = d;
  for (const id of d.in) {
    const p = players.find((q) => q.id === id);
    if (next.phase !== 'fight' || !p || !(next.hearts[id] > 0)) continue;
    if (isOut(d, p)) next = lose(next, id, OUTSIDE_PER_S * dt);
  }
  return next;
}

const isId = (v: unknown): v is PlayerId => isInt(v) && v >= 0 && v < 256;
const isIds = (v: unknown): v is PlayerId[] => Array.isArray(v) && v.length <= 8 && v.every(isId);
const counts = (o: unknown, ids: PlayerId[]) => isObject(o) && ids.every((id) => Number.isFinite(o[id]));
/** Whether `d` is a battle's record: a friend's browser is told of it by another's. */
export function isDuel(d: unknown): d is Duel | null {
  if (d === null) return true;
  if (!isObject(d) || !isIds(d.in)) return false;
  if (d.phase === 'ask') return isId(d.by) && isIds(d.asked);
  return (d.phase === 'count' || d.phase === 'fight' || d.phase === 'over') && isInt(d.n) && counts(d.hearts, d.in) && counts(d.wins, d.in)
    && (d.won === null || isId(d.won)) && isPlace(d.at)
    && (d.hit === null || (isObject(d.hit) && isInt(d.hit.n) && isId(d.hit.by) && isId(d.hit.to) && isBlow(d.hit.k) && (d.hit.a === undefined || d.hit.a === 'parry' || d.hit.a === 'guard')));
}

/** The round's time is up: the most hearts take it, and nobody when they are level. */
export function timeUp(d: Battle): Battle {
  const best = Math.max(...d.in.map((id) => d.hearts[id]));
  const top = d.in.filter((id) => d.hearts[id] === best);
  return wonBy(d, top.length === 1 ? top[0] : null);
}

/** A real fight breaks in: the battle is off, and nobody has won it. */
export const breakOff = (d: Duel | null): Battle | null => (!d || d.phase === 'ask' ? null : d.phase === 'over' ? d : { ...d, phase: 'over', won: null, off: true });

/** `id` went home, fell in the real world or gave up: the rest go on, and the last one left has won. */
export function leave<D extends Duel | null>(d: D, id: PlayerId): D | Battle | Asking | null {
  if (!d || d.phase === 'over' || !d.in.includes(id)) return d;
  if (d.phase === 'ask') return id === d.by ? null : { ...d, in: d.in.filter((p) => p !== id) };
  const rest = d.in.filter((p) => p !== id);
  if (rest.length < 2) return { ...d, in: rest, phase: 'over', won: rest[0] ?? null };
  const up = rest.filter((p) => d.hearts[p] > 0);
  return d.phase === 'fight' && up.length < 2 ? wonBy({ ...d, in: rest }, up[0] ?? null) : { ...d, in: rest };
}
