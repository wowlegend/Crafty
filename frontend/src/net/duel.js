// duel.js — the friendly battle's rules, pure. A friend asks, whoever stands near may say yes, a ring of light rises round
// them, and the first to win two rounds wins. It is fought with battle hearts of its own: every player has the same, every
// kind of blow takes the same from anyone, and nobody's health, gear or coins are in it.
//
// The world's leader holds the one record (`duel` in the store, net/shared.js) and moves it with these; net/duelRun.js
// runs them.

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
export const BLOWS = Object.freeze({ light: 9, finisher: 15, heavy: 24, spell: 12 });
const REACH = Object.freeze({ light: 7.5, finisher: 7.5, heavy: 7.5, spell: 70 });
/** One fighter's blows come no quicker than this: the sword's own string is slower. */
const GAP_MS = 180;
/** Outside the ring the hearts run out this fast, a second. */
const OUTSIDE_PER_S = 18;

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const each = (ids, v) => Object.fromEntries(ids.map((id) => [id, v]));

/** Ask for a battle: `by` a player, `near` the friends beside them. Null when there is nobody to ask. */
export const ask = (by, near) => (near.length ? { phase: 'ask', by: by.id, asked: near.map((p) => p.id), in: [by.id] } : null);

/** `id` answers. The battle begins once everyone asked has, if anyone said yes; null when nobody did. */
export function answer(d, id, yes, players) {
  if (d?.phase !== 'ask' || !d.asked.includes(id)) return d;
  const next = { ...d, asked: d.asked.filter((a) => a !== id), in: yes ? [...d.in, id] : d.in };
  return next.asked.length ? next : begin(next, players);
}

/** The ring rises in the middle of those who came. Null when they are not two. */
export function begin(d, players) {
  const who = d.in.map((id) => players.find((p) => p.id === id)).filter(Boolean);
  if (who.length < 2) return null;
  const mid = (k) => who.reduce((n, p) => n + p[k], 0) / who.length;
  const ids = who.map((p) => p.id);
  return round({ in: ids, at: ['x', 'y', 'z'].map(mid), wins: each(ids, 0), n: 0, hit: null, won: null });
}

const round = (d, won = null) => ({ ...d, phase: 'count', n: d.n + 1, hearts: each(d.in, HEARTS), won, hit: null });
export const fight = (d) => ({ ...d, phase: 'fight', won: null });

function wonBy(d, id) {
  const wins = id === null ? d.wins : { ...d.wins, [id]: d.wins[id] + 1 };
  if (id !== null && wins[id] >= WINS) return { ...d, wins, phase: 'over', won: id };
  return d.n >= MAX_ROUNDS ? { ...d, wins, phase: 'over', won: null } : round({ ...d, wins }, id);
}

/** Take `n` hearts from `id`; the last one standing wins the round. */
function lose(d, id, n, hit = d.hit) {
  const hearts = { ...d.hearts, [id]: Math.max(0, d.hearts[id] - n) };
  const next = { ...d, hearts, hit };
  const up = d.in.filter((p) => hearts[p] > 0);
  return up.length > 1 ? next : wonBy(next, up[0] ?? null);
}

/** A blow of `kind` from one player to another, each { id, x, z, dodging }, or the same record when it does not count. */
export function strike(d, from, to, kind, sinceLast) {
  if (d?.phase !== 'fight' || !from || !to || from.id === to.id || !Object.hasOwn(BLOWS, kind) || !(sinceLast >= GAP_MS)) return d;
  if (!(d.hearts[from.id] > 0) || !(d.hearts[to.id] > 0) || to.dodging) return d;
  if (flat(from, to) > REACH[kind] || flat(to, { x: d.at[0], z: d.at[2] }) > RING_M + 4) return d;
  return lose(d, to.id, BLOWS[kind], { n: (d.hit?.n ?? 0) + 1, by: from.id, to: to.id, k: kind });
}

/** Whoever is outside the ring pays for each second of it. */
export function outside(d, players, dt) {
  let next = d;
  for (const id of d.in) {
    const p = players.find((q) => q.id === id);
    if (next.phase !== 'fight' || !p || !(next.hearts[id] > 0)) continue;
    if (flat(p, { x: d.at[0], z: d.at[2] }) > RING_M) next = lose(next, id, OUTSIDE_PER_S * dt);
  }
  return next;
}

const isId = (v) => Number.isInteger(v) && v >= 0 && v < 256;
const counts = (o, ids) => !!o && typeof o === 'object' && ids.every((id) => Number.isFinite(o[id]));
/** Whether `d` is a battle's record: a friend's browser is told of it by another's. */
export function isDuel(d) {
  if (d === null) return true;
  if (typeof d !== 'object' || !Array.isArray(d.in) || d.in.length > 8 || !d.in.every(isId)) return false;
  if (d.phase === 'ask') return isId(d.by) && Array.isArray(d.asked) && d.asked.every(isId);
  return ['count', 'fight', 'over'].includes(d.phase) && Number.isInteger(d.n) && counts(d.hearts, d.in) && counts(d.wins, d.in)
    && (d.won === null || isId(d.won)) && Array.isArray(d.at) && d.at.length === 3 && d.at.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)
    && (d.hit === null || (typeof d.hit === 'object' && isId(d.hit.by) && isId(d.hit.to) && typeof d.hit.k === 'string'));
}

/** The round's time is up: the most hearts take it, and nobody when they are level. */
export function timeUp(d) {
  const best = Math.max(...d.in.map((id) => d.hearts[id]));
  const top = d.in.filter((id) => d.hearts[id] === best);
  return wonBy(d, top.length === 1 ? top[0] : null);
}

/** `id` went home, fell in the real world or gave up: the rest go on, and the last one left has won. */
export function leave(d, id) {
  if (!d || d.phase === 'over' || !d.in.includes(id)) return d;
  if (d.phase === 'ask') return id === d.by ? null : { ...d, in: d.in.filter((p) => p !== id) };
  const rest = d.in.filter((p) => p !== id);
  if (rest.length < 2) return { ...d, in: rest, phase: 'over', won: rest[0] ?? null };
  const up = rest.filter((p) => d.hearts[p] > 0);
  return d.phase === 'fight' && up.length < 2 ? wonBy({ ...d, in: rest }, up[0] ?? null) : { ...d, in: rest };
}
