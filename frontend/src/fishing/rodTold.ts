// rodTold.ts: a cast as a friend's page is told of it (net/ways.ts), and stood up again there. Pure. The two run the same rules (line.ts) between one
// word and the next, so that a float that rides the waves for ten seconds is told of once, and only a fight on the line many times a second.
import { cm, soon, type Way } from '../net/ways.ts';
import { FISH, FISH_BY_ID, FLOTSAM, TIDEWYRM, type Catch, type CatchId } from './fish.ts';
import type { FishPose } from './fishPose.ts';
import { cast as castLine, type Cast, type Phase } from './line.ts';

/** In the order friends' pages name them by: a new one goes at the end. */
const KINDS: readonly CatchId[] = [...FISH.map((f) => f.id), ...FLOTSAM.map((f) => f.id), TIDEWYRM.id];
const PHASES = ['out', 'wait', 'bite', 'fight', 'land'] as const satisfies readonly Phase[];
/** After those: the catch is held up to be looked at. */
const SHOWN = PHASES.length;
const RUNS = 1, PULLS_OUT = 2;

type From = NonNullable<FishPose['from']>;

/** A line that is out: its phase, what is on it and how long that is; the line's metres, its strain and its sway; the fish's mood, how long it stands reared, when it
 *  bites and how often it will nose the bait before; where it was cast from, and which way. */
export const tellCast = (c: Readonly<Cast>, from: Readonly<From>): Way => [
  PHASES.indexOf(c.phase as typeof PHASES[number]), KINDS.indexOf(c.prey.id), Math.round(c.prey.cm ?? 0), cm(c.dist), Math.round(c.tension * 20), cm(c.sway % (Math.PI * 2)),
  (c.running ? RUNS : 0) | (c.pullOut ? PULLS_OUT : 0), cm(c.rear > 0 ? 1 : 0), cm(c.phase === 'wait' ? c.biteAt : 0), c.nibbles.length, cm(from.x), Math.round(from.dx * 1000), Math.round(from.dz * 1000), cm(from.z),
];
export const tellCatch = (caught: Pick<Catch, 'id' | 'cm'>): Way => [SHOWN, KINDS.indexOf(caught.id), Math.round(caught.cm ?? 0)];

/** A friend's rod as it is drawn: the record fishing/scene.tsx draws from, and the catch they hold up. */
export interface TheirRod extends Pick<FishPose, 'cast' | 'from' | 'fx' | 'fy' | 'fz'> { card: { id: CatchId; cm: number } | null; heard: Way | null }
export const makeTheirRod = (): TheirRod => ({ cast: null, from: null, fx: 0, fy: 0, fz: 0, card: null, heard: null });

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The most metres of line there are, and the furthest from its angler that a cast was made: more makes no sense. */
const LONGEST_M = 50, STRAY_M = 30;

/** One frame of it, `dt` seconds; `w` is what was last told, null for nothing, and `near` where the friend stands. */
export function runRod(r: TheirRod, w: Way | null, near: { x: number; z: number }, dt: number): void {
  const kind = w ? KINDS[w[1]] : undefined, phase = w ? PHASES[w[0]] : undefined;
  r.card = w && w[0] === SHOWN && kind && w.length > 2 ? r.card ?? { id: kind, cm: within(w[2], 0, 9000) } : null;
  const from = w && phase && w.length > 13 ? { x: w[10] / 100, z: w[13] / 100, dx: w[11] / 1000, dz: w[12] / 1000 } : null;
  if (!w || !phase || !from || Math.hypot(from.x - near.x, from.z - near.z) > STRAY_M) { r.cast = r.from = r.heard = null; return; }
  const dist = within(w[3] / 100, 0, LONGEST_M), fresh = !r.cast || (r.heard !== w && phase === 'out' && r.cast.phase !== 'out');
  if (!r.cast || fresh) {
    const cmLong = within(w[2], 0, 9000), id = kind ?? 'soggyboot';
    r.cast = castLine<Catch>(dist, { id, cm: cmLong, rarity: 'common', coins: 0, fish: FISH_BY_ID[id], ...(FLOTSAM.some((f) => f.id === id) && { flotsam: true }), ...(id === TIDEWYRM.id && { monster: true, fish: TIDEWYRM }) }, () => 0);
    r.from = from;
  }
  const c = r.cast, k = soon(dt), was = r.from!;
  c.t += dt;
  c.dip = Math.max(0, c.dip - dt * 4);
  if (r.heard !== w) {
    r.heard = w;
    if (c.phase !== phase) { c.phase = phase; c.t = 0; }
    c.running = (w[6] & RUNS) !== 0;
    c.pullOut = w[6] & PULLS_OUT;
    c.rear = w[7] ? 1 : 0;
    c.biteAt = within(w[8] / 100, 0, 60);
    const left = within(w[9], 0, 9);
    if (phase === 'wait' && left < c.nibbles.length) c.dip = 1;
    c.nibbles = Array.from({ length: left }, () => Infinity);
  }
  if (phase === 'fight') {
    const to = w[5] / 100;
    c.sway += dt * (c.running ? 2.6 : 1);
    c.sway += Math.atan2(Math.sin(to - c.sway), Math.cos(to - c.sway)) * k;
  } else c.sway = w[5] / 100;
  c.tension += (within(w[4] / 20, 0, 1) - c.tension) * k;
  c.dist += (dist - c.dist) * k;
  was.x += (from.x - was.x) * k; was.z += (from.z - was.z) * k;
  was.dx = from.dx; was.dz = from.dz;
}
