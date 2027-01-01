// rules.ts: the Lantern Road, pure. Every day the wind strings five islands into a road over the village, the same for everybody. Each holds a
// trial and an unlit lantern; when the trial is over the lantern burns, a power is chosen, and two smaller lanterns wait to carry the player on,
// each to another island. On the fifth waits a lord. Whoever lights the last takes one power home for good, and may go on: the wind strings five islands
// more, stronger, under one law more (laws.ts), again and again for as long as they dare.
//
// The first road of a day is everybody's in the world. Once all five of its lanterns have burned, whoever takes the lantern at the gate again finds five others,
// and five others every time after that: two of two who had walked both ways of a day's road had nothing left to come back for that evening.
//
// `day` below is a road's number (roadNo): the day, how many whole roads the run has behind it, and which of that day's flights it is. Each is a road of its own.
// The world's record is { heard, seen, best, day, lit, run }: `best` the most lanterns ever lit in one go, `lit` the most today. A run is
// { id, day, at, side, phase }: `trial` until it is over, `gift` while powers are chosen, `ways` while the lanterns wait, `home` on the last once all is won.
import { seeded, smoothstep } from '../../utils/maths.ts';
import { readable, set, whole } from '../record.ts';
import { NATURES, lordOf, type Lord } from '../../night/lords/rules.ts';

export const LAST = 4;
/** A road's number: the day it hangs, how many roads the run has behind it, and which of the day's flights it is: 0 for the one that is everybody's. */
const ROADS = 100000, MOST_ROADS = 10, FLIGHTS = ROADS * MOST_ROADS, MOST_FLIGHTS = 1000;
export const roadNo = (day: number, legs: number, flight = 0) => flight * FLIGHTS + legs * ROADS + day;
export const dayOf = (road: number) => road % ROADS;
export const legsOf = (road: number) => Math.floor((road % FLIGHTS) / ROADS);
export const flightOf = (road: number) => Math.floor(road / FLIGHTS);
/** Which lantern of a whole run that is, counted from 0. */
export const lampNo = (run: { readonly day: number; readonly at: number }) => legsOf(run.day) * (LAST + 1) + run.at;
export const LANDS = ['meadow', 'snow', 'ember', 'autumn', 'crystal'] as const;
export type Land = (typeof LANDS)[number];
/** crowd: beat who comes. duel: beat one great one. light: stay in a light that walks. thief: catch what runs. song: play back what the stones sing.
 *  bells: have the storm ring them. volley: strike a stone king's fire back at him. */
export const TRIALS = ['crowd', 'duel', 'light', 'thief', 'song', 'bells', 'volley'] as const;
export type Trial = (typeof TRIALS)[number] | 'lord';
/** The two that are no fight. They never wait side by side: whoever came to fight would find a fork with nothing on it for them. */
const QUIET: readonly Trial[] = ['light', 'song'];
/** What an island gives past its power: a second power, health, coins, a crate. */
export const PRIZES = ['power', 'heart', 'coins', 'crate'] as const;
export type Prize = (typeof PRIZES)[number] | 'home';
export interface Isle { readonly land: Land; readonly trial: Trial; readonly prize: Prize; /** Its own number, for its shape and who is on it. */ readonly seed: number }
/** The ways on at each step: one island on the first and the last, two between them. */
export interface Road { readonly day: number; readonly steps: readonly (readonly Isle[])[]; readonly lord: Lord }

const roads = new Map<number, Road>();
const drawn = <T,>(from: readonly T[], roll: () => number, not: readonly T[] = []): T => { const open = from.filter((v) => !not.includes(v)); return open[Math.floor(roll() * open.length)]!; };
/** `from` in another order, and the same one in every browser: a sort by chance is not. */
const dealt = <T,>(from: readonly T[], roll: () => number): T[] => { const out = [...from]; for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(roll() * (i + 1)); [out[i], out[k]] = [out[k]!, out[i]!]; } return out; };
/** The natures of a lord that need no village round them. */
const ALOFT = NATURES.filter((n) => !['thirsting', 'tethered', 'many', 'digging'].includes(n));

export function roadOf(day: number): Road {
  const known = roads.get(day);
  if (known) return known;
  const roll = seeded(day * 7919 + 13), steps: Isle[][] = [];
  for (let i = 0; i < 3; i++) roll();
  const isle = (trial: Trial, prize: Prize, land: Land): Isle => ({ land, trial, prize, seed: 1 + Math.floor(roll() * 1e6) });
  // Seven kinds of trial and seven islands before the lord's: each hangs there once. A player who flew twenty islands was offered the same two at fork after fork.
  // The stones ask for quiet and patience: not the first thing up there.
  const first: Trial = flightOf(day) || legsOf(day) ? drawn(TRIALS, roll, ['song']) : 'crowd', deck = dealt(TRIALS.filter((t) => t !== first), roll);
  steps.push([isle(first, drawn(['coins', 'power'], roll), drawn(LANDS, roll))]);
  // The two that are no fight never wait side by side.
  const calm = deck.findIndex((t) => QUIET.includes(t)), twin = calm ^ 1;
  if (calm >= 0 && QUIET.includes(deck[twin]!)) { const at = (twin + 2) % deck.length; [deck[twin], deck[at]] = [deck[at]!, deck[twin]!]; }
  let lands: readonly Land[] = [steps[0]![0]!.land];
  for (let i = 1; i < LAST; i++) {
    const p = drawn(PRIZES, roll), q = drawn(PRIZES, roll, [p]), l = drawn(LANDS, roll, lands), m = drawn(LANDS, roll, [...lands, l]);
    steps.push([isle(deck[2 * i - 2]!, p, l), isle(deck[2 * i - 1]!, q, m)]);
    lands = [l, m];
  }
  steps.push([isle('lord', 'home', drawn(LANDS, roll, lands))]);
  // A lord of the nights, of natures that a rock in the sky has room for, and none of the ones that led the day before or the road before.
  const led = (n: number) => ALOFT[(dayOf(n) + 2 * legsOf(n) + 3 * flightOf(n)) % ALOFT.length]!, mine = led(day), not = [led(day + 1), led(day + ALOFT.length - 1)];
  // And in another body than the ones of the roads before it in the same flight: three in four of them were the same beast.
  const worn = legsOf(day) ? Array.from({ length: Math.min(4, legsOf(day)) }, (_, i) => roadOf(day - (i + 1) * ROADS).lord.type) : [];
  let lord = lordOf({ seed: day, night: 5 });
  for (let k = 1; k < 900 && !(lord.natures.every((n) => ALOFT.includes(n) && !not.includes(n)) && lord.natures.includes(mine) && (k > 600 || !worn.includes(lord.type))); k++) lord = lordOf({ seed: day + k * 997, night: 5 });
  const road = Object.freeze({ day, steps, lord });
  roads.set(day, road);
  return road;
}

export type Phase = 'trial' | 'gift' | 'ways' | 'home';
export interface Run { readonly id: number; readonly day: number; readonly at: number; readonly side: number; readonly phase: Phase }
export interface RoadStory { readonly heard: boolean; readonly seen: boolean; readonly best: number; readonly day: number; readonly lit: number; readonly run: Run | null }
export const FRESH: RoadStory = Object.freeze({ heard: false, seen: false, best: 0, day: 0, lit: 0, run: null });
const DAYS = MOST_FLIGHTS * FLIGHTS;
/** The road that hangs in the sky while nobody is on it: the last of today's, or today's first. */
export const hangs = (s: Pick<RoadStory, 'day'>, today: number) => (dayOf(s.day) === today ? s.day : today);
/** The road that the lantern at the gate goes up to: today's until all five of it burn, and then another every time. */
export const nextRoad = (s: Pick<RoadStory, 'day' | 'lit'>, today: number) => (dayOf(s.day) === today && (flightOf(s.day) || s.lit > LAST) ? roadNo(today, 0, 1 + (flightOf(s.day) % (MOST_FLIGHTS - 1))) : today);

/** A record from a save or a friend: anything may stand in it. */
export function sanitize(raw: { readonly [K in keyof RoadStory]?: unknown } | null | undefined): RoadStory {
  if (!readable(raw)) return FRESH;
  const r = raw.run as { [K in keyof Run]?: unknown } | null | undefined, id = whole(r?.id, Number.MAX_SAFE_INTEGER), day = whole(r?.day, DAYS);
  const phase = (['trial', 'gift', 'ways', 'home'] as const).find((p) => p === r?.phase), best = whole(raw.best, MOST_ROADS * (LAST + 1));
  return {
    heard: raw.heard === true || best > 0, seen: raw.seen === true || best > 0, best, day: whole(raw.day, DAYS), lit: whole(raw.lit, LAST + 1),
    run: id && dayOf(day) && phase ? { id, day, at: whole(r?.at, LAST), side: r?.side === 1 ? 1 : 0, phase } : null,
  };
}

export function step(s: RoadStory, event: string, arg?: unknown): RoadStory {
  const r = s.run, a = (readable(arg) ? arg : {}) as { id?: unknown; day?: unknown };
  switch (event) {
    case 'heard': return set(s, 'heard');
    case 'seen': return s.seen ? s : { ...s, heard: true, seen: true };
    case 'begin': {
      const id = whole(a.id, Number.MAX_SAFE_INTEGER), day = whole(a.day, DAYS);
      return r || !id || !day ? s : { ...s, heard: true, seen: true, day, lit: s.day === day ? s.lit : 0, run: { id, day, at: 0, side: 0, phase: 'trial' } };
    }
    case 'lit': return r?.phase === 'trial' && r.at === arg ? { ...s, best: Math.max(s.best, lampNo(r) + 1), lit: Math.max(s.lit, Math.min(LAST, lampNo(r)) + 1), run: { ...r, phase: 'gift' } } : s;
    case 'open': return r?.phase === 'gift' && r.at === arg ? { ...s, run: { ...r, phase: r.at === LAST ? 'home' : 'ways' } } : s;
    case 'go': return r?.phase === 'ways' && (arg === 0 || arg === 1) && roadOf(r.day).steps[r.at + 1]?.[arg] ? { ...s, run: { ...r, at: r.at + 1, side: arg, phase: 'trial' } } : s;
    // Past the lord it is another road.
    case 'on': return r?.phase === 'home' && legsOf(r.day) < MOST_ROADS - 1 ? { ...s, run: { ...r, day: r.day + ROADS, at: 0, side: 0, phase: 'trial' } } : s;
    case 'end': return r ? { ...s, run: null } : s;
    default: return s;
  }
}

/** Where the player is on the road of `run`. */
export const isleOf = (run: Pick<Run, 'day' | 'at' | 'side'>): Isle => roadOf(run.day).steps[run.at]![run.side] ?? roadOf(run.day).steps[run.at]![0]!;

/** What a lantern pays each player who stood under it; `at` counts on past the fifth (lampNo). */
export const payOf = (at: number) => ({ coins: 6 + 4 * at, xp: 30 + 22 * at });
/** The share of it that a lantern of the day's own road pays whoever has lit it before, and then no crate, no coins more and no relic. A road of another flight pays in full, but no relic:
 *  one of those a day. */
export const AGAIN = 0.25;
/** What an island gives once. */
export const ONCE = ['coins', 'crate', 'home'] as const;
export const clockOf = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
/** An island's monsters against the ones outside, by how far along it is: the powers picked on the way are what carries a player past it. Each whole road that is behind the run makes them
 *  last a fifth longer besides: ten powers in, a sixteenth island was over before its monsters had walked up. */
export const strengthOf = (at: number, hit: number, hold: number, legs = 0) => ({ health: hit ** 0.85 * 1.3 ** at * 1.2 ** legs, damage: 1.2 * hold ** 0.8 * 1.16 ** at });
/** How far along an island is for that: a road begins again a little under where the one before it ended. */
export const farOf = (run: { readonly day: number; readonly at: number }) => run.at + 3.2 * legsOf(run.day);
/** The least a crate of the road holds: a lord's more, and one of a later road more again. */
export const leastOf = (run: { readonly day: number; readonly at: number }) => (['uncommon', 'rare', 'legendary', 'mythic'] as const)[Math.min(3, (run.at === LAST ? 1 : 0) + legsOf(run.day))]!;

/** Who comes on a crowd's island in two goes, by its land. */
const CROWDS: Readonly<Record<Land, readonly (readonly [type: string, n: number])[]>> = {
  meadow: [['zombie', 4], ['spider', 3]], snow: [['duskhound', 5], ['skeleton', 2]], ember: [['emberhusk', 4], ['skitterling', 5]],
  autumn: [['skeleton', 3], ['moss_brute', 1], ['zombie', 2]], crystal: [['skitterling', 9], ['spider', 2]],
};
export interface Foe { readonly type: string; readonly elite?: 'ember' | 'captain'; readonly great?: true }
export function crowdOf(land: Land, at: number, players = 1, many = 1, legs = 0): Foe[] {
  const k = (1 + 0.22 * at + 0.3 * Math.min(4, legs)) * (1 + 0.6 * (players - 1)) * many, out: Foe[] = CROWDS[land].flatMap(([type, n]) => Array.from({ length: Math.max(1, Math.round(n * k)) }, () => ({ type })));
  if (at >= 2 || legs) out.push({ type: CROWDS[land][0]![0], elite: 'ember' });
  if (legs) out.push({ type: CROWDS[land].at(-1)![0], elite: 'captain' });
  return out;
}
/** Who waits alone on a duel's island. */
export const DUELS: Readonly<Record<Land, string>> = { meadow: 'moss_brute', snow: 'duskhound', ember: 'emberhusk', autumn: 'skeleton', crystal: 'spider' };
/** Who comes to stop whoever lights a lantern some other way than by beating them. None that shoots: archers stood off at the rim of a light that was theirs to put out. */
export const RAIDERS: Readonly<Record<Land, string>> = { meadow: 'zombie', snow: 'duskhound', ember: 'skitterling', autumn: 'zombie', crystal: 'skitterling' };

/** How long a light asks to be stood in, seconds, and the share of it that whoever falls in it is worth; how wide it is; how fast it walks. After `walks` ms it trembles for `warns` and leaps so far off, in `leaps` ms: a player who
 *  stood in one that only walked had half a minute with nothing to do. */
export const LIGHT = Object.freeze({ secs: 14, feeds: 0.08, r: 3.6, mps: 1.15, walks: 3600, warns: 850, leaps: 620, far: 9 });
/** Where the light of an island is, `ms` after it was lit: `trembles` from 0 to 1 before a leap, `leaps` while it is in the air. */
export function lightAt(seed: number, ms: number): { x: number; z: number; trembles: number; leaps: boolean } {
  const { walks, warns, leaps, far, mps } = LIGHT, each = walks + warns + leaps, n = Math.floor(ms / each), t = ms - n * each, turn = (seed % 100) / 16;
  const on = (s: number) => ({ x: Math.sin(s + turn) * 7.5 * (0.75 + 0.25 * Math.sin(s * 0.7)), z: Math.sin((s + turn) * 1.6) * 6.5 });
  // It walks a winding path; a leap goes on to where that path is far from here.
  const pace = mps / 7.5 / 1000, sums = leapt(seed, n, on, far, pace * (walks + warns)), from = sums + pace * Math.min(t, walks + warns);
  if (t < walks + warns) return { ...on(from), trembles: Math.max(0, (t - walks) / warns), leaps: false };
  const a = on(from), b = on(leapt(seed, n + 1, on, far, pace * (walks + warns))), k = smoothstep(0, 1, (t - walks - warns) / leaps);
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, trembles: 0, leaps: true };
}
const starts = new Map<number, number[]>();
/** Where on its path it stands after `n` leaps. */
function leapt(seed: number, n: number, on: (s: number) => { x: number; z: number }, far: number, walk: number): number {
  let all = starts.get(seed);
  if (!all) starts.set(seed, all = [0]);
  while (all.length <= n) {
    const s = all.at(-1)! + walk, a = on(s); let to = s + 1.2, best = 0;
    for (let d = 1.2; d < 5; d += 0.1) { const b = on(s + d), off = Math.hypot(a.x - b.x, a.z - b.z); if (off > best) { best = off; to = s + d; } if (off > far) break; }
    all.push(to);
  }
  return all[n]!;
}
/** The stones that sing: how many, and how long they wait for an answer before they sing again. */
export const SONG = Object.freeze({ stones: 4, noteMs: 560, waitsMs: 8000 });
/** How long each of their songs is, by how many whole roads lie behind: at the eighteenth lantern they sang what they had sung at the third. */
export const songsOf = (legs: number): readonly number[] => [[3, 4], [4, 5], [4, 5, 6]][Math.min(2, legs)]!;
export const songOf = (isle: Pick<Isle, 'seed'>, round: number, legs = 0): number[] => {
  const roll = seeded(isle.seed * 31 + round * 7), out: number[] = [];
  for (let i = 0; i < 4; i++) roll();
  while (out.length < songsOf(legs)[round]!) { const n = Math.floor(roll() * SONG.stones); if (n !== out.at(-1)) out.push(n); }
  return out;
};
/** The one that runs: the blows it takes to stop it, how long it stays and how fast it is; and both again for each whole road behind the run. */
export const THIEF = Object.freeze({ blows: 5, secs: 42, mps: 5.6, more: 2, faster: 1.14 });
