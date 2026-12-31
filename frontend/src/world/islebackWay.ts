// The way of the Isleback (world/isleback.ts) over the land, from the world's clock alone, so friends see it in one place. In a world's first day it only goes
// over. After that it stops for the fire: it comes down over the Hearth and hangs there a while, its water falling on the square, swims once round the land, hangs over the
// square again, goes a small round over the village and its woods, and hangs there a last time before it goes home into the haze. Whoever gets on at the second stop has that
// round before them: it was twenty seconds once (playtest, 31 Dec 2026). Pure.
import * as THREE from 'three';
import { HUB_FIRE, HUB_FOOT_Y } from './hubLayout.ts';

/** What its way is laid by: metres it swims in a unit of the game's clock (a day has 1200), and so many units before it is over the fire and after it leaves it that
 *  it is in the sky at all. It comes out of the haze and goes into it for so many of those. */
const PACE = 5, STAY = 165, LEAVES = 125;
export const HAZE = 26;
/** How high over the ground it keeps at the least, its usual height, and its turn: from so long before the fire to so long before, and the sharpest it takes. */
const OVER = 80, HIGH = 156, TURNS = [112, 38] as const, MOST = 1.75;

/** Where it stops: its pace there, how long it slows for, how far it comes down. */
const HANGS = { pace: 0.8, over: 24, down: 21 };
/** Its round: how far it turns, how wide, and for what share of the turn it leans into it and out again. */
interface Round { turn: number; wide: number; ease: number }
const ROUND: Round = { turn: Math.PI * 1.5, wide: 330, ease: 0.16 };
/** And the small one after it. */
const AGAIN: Round = { turn: Math.PI * 1.5, wide: 125, ease: 0.2 };
/** Where the pond on its back runs over, in its own space, and the place on the square that this falls on. */
export const LIP = { x: -28, y: -0.4, z: 12 }, SQUARE = { x: 1, z: 4 };
/** What hangs from it falls as things do, half of g a second squared, and the air takes the beast's own way from it by so much a second. */
const FALLS = 4.6, DRAGS = 0.8;
/** How long water has fallen that is `drop` metres under it, seconds, and how far behind the beast it is by then, for each m/s that it swims. */
export const fallen = (drop: number) => Math.sqrt(Math.max(0, drop) / FALLS), trails = (ago: number) => ago - (1 - Math.exp(-ago * DRAGS)) / DRAGS;

/** When it is over the fire, and where the light stands then (east and south, from the ground to the sun or the moon). A new world sees it once in its
 *  first three minutes and again in its first night; after that it comes at dusk one day, by night the next, stays away for one, and is there at dawn: each
 *  time it has gone home before it comes again. */
const DAY = 1200, FIRST = { at: 360, light: [-0.57, -0.82] }, DUSK = { at: 575, light: [0.68, -0.74] }, DAWN = { at: 145, light: [-0.74, 0.67] }, NIGHT = { at: 910, light: [0.38, -0.92] };
/** `stops`: it hangs over the square, and is there again `back` units later and once more at `lets`, where it lets off whoever is on it. `ends`: how long after
 *  `at` it is gone. */
export interface Visit { at: number; light: readonly number[]; stops: boolean; back: number; lets: number; ends: number }

const { smoothstep, clamp } = THREE.MathUtils;
/** The turn of a round, a hundredth of it at a time: its bearing, and how far that has brought it. */
function bendOf({ turn, wide, ease }: Round) {
  const N = 400, eased = Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N; return smoothstep(u, 0, ease) * smoothstep(1 - u, 0, ease); }), sum = eased.reduce((a, b) => a + b, 0);
  const long = turn * wide * (N / sum), step = long / N, bears = [0], x = [0], z = [0];
  for (let i = 0; i < N; i++) { const a = bears[i]!, b = a + (eased[i]! / sum) * turn, m = (a + b) / 2; bears.push(b); x.push(x[i]! + Math.cos(m) * step); z.push(z[i]! + Math.sin(m) * step); }
  // Straight out, round, and straight back to where it set out: both straights are as long as that takes.
  const straight = Math.hypot(x[N]!, z[N]!) / (2 * Math.abs(Math.cos(turn / 2)));
  return { turn, step, bears, straight, /** How long it takes: the slowness at both ends of it costs as much as this. */ units: Math.round((long + straight * 2 + (PACE - HANGS.pace) * HANGS.over * Math.sqrt(Math.PI)) / PACE) };
}
const BEND = bendOf(ROUND), SMALL = bendOf(AGAIN);
const BACK = BEND.units, LETS = BACK + SMALL.units;
const slow = (t: number, { back, lets }: Visit) => Math.min(1, [0, back, lets].reduce((sum, at) => sum + Math.exp(-(((t - at) / HANGS.over) ** 2)), 0));
/** How far round it is `m` metres on: its bearing off the one it set out on. */
const roundAt = (m: number, b: typeof BEND) => { const f = clamp((m - b.straight) / b.step, 0, b.bears.length - 1), i = Math.min(b.bears.length - 2, Math.floor(f)); return b.bears[i]! + (b.bears[i + 1]! - b.bears[i]!) * (f - i); };

/** The visit that `clock` is in, or null. */
export function visitAt(clock: number): Visit | null {
  const today = Math.floor(clock / DAY);
  for (let day = Math.max(0, today - 1); day <= today + 1; day++) for (const v of day === 0 ? [FIRST, NIGHT] : [[DAWN], [DUSK], [NIGHT], []][day % 4]!) {
    const at = day * DAY + v.at, stops = day > 0, back = stops ? BACK : 0, lets = stops ? LETS : 0, ends = stops ? LETS + LEAVES : STAY;
    if (clock >= at - STAY && clock <= at + ends) return { at, light: v.light, stops, back, lets, ends };
  }
  return null;
}

/** Its way through one visit, a place for each unit of the clock: x, y, z and its bearing. */
export interface Way { visit: Visit; path: Float32Array }
/**
 * It swims away from the light, so its shadow is over the fire a good while before it is. It comes from the north, where the mountain is, and leans into a
 * turn on its way, which shows the wood on its back to whoever stands in the village; at dawn that would be too sharp a turn, and it comes out of the sun.
 */
export function layWay(visit: Visit, groundAt: (x: number, z: number) => number): Way {
  const n = STAY + visit.ends + 1, path = new Float32Array(n * 4), away = Math.atan2(-visit.light[1]!, -visit.light[0]!), from = Math.atan2(0.98, -0.18), off = Math.atan2(Math.sin(from - away), Math.cos(from - away)), turn = Math.abs(off) > MOST ? 0 : off;
  const side = -Math.sign(turn) || 1, pace = (t: number) => (visit.stops ? PACE - (PACE - HANGS.pace) * slow(t, visit) : PACE);
  const { back, lets } = visit, mid = away + side * BEND.turn, last = visit.stops ? mid + side * SMALL.turn : away, leaves = Math.sign(turn) * 0.7;
  let half = 0; // metres it has swum at its second stop
  const bears = (t: number, m: number) => (t <= 0 ? away + turn * smoothstep(-t, TURNS[1], TURNS[0]) : visit.stops && t < back ? away + side * roundAt(m, BEND) : visit.stops && t < lets ? mid + side * roundAt(m - half, SMALL)
    : last - leaves * smoothstep(t - lets, 30, 130));
  // Where its middle is when the water off its back falls on the square, or, where it only goes over, when it is over the fire.
  const lie = (b: number) => { const h = { x: Math.cos(b), z: Math.sin(b) }, aft = LIP.z + (trails(fallen(HIGH - HANGS.down + LIP.y - HUB_FOOT_Y)) * HANGS.pace * DAY) / 480; return { x: SQUARE.x + h.z * LIP.x + h.x * aft, z: SQUARE.z - h.x * LIP.x + h.z * aft }; };
  const first = visit.stops ? lie(away) : HUB_FIRE, set = (t: number, x: number, z: number, b: number) => path.set([x, 0, z, b], (t + STAY) * 4);
  const FINE = 8;
  let x: number = first.x, z: number = first.z, m = 0;
  for (let t = 0; t <= visit.ends; t++) {
    if (t === back) half = m;
    set(t, x, z, bears(t, m));
    for (let i = 0; i < FINE; i++) { const at = t + (i + 0.5) / FINE, by = pace(at) / FINE, b = bears(at, m + by / 2); x += Math.cos(b) * by; z += Math.sin(b) * by; m += by; }
  }
  x = first.x; z = first.z;
  for (let t = 0; t >= -STAY; t--) {
    set(t, x, z, bears(t, 0));
    for (let i = 0; i < FINE; i++) { const at = t - (i + 0.5) / FINE, by = pace(at) / FINE, b = bears(at, 0); x -= Math.cos(b) * by; z -= Math.sin(b) * by; }
  }
  if (visit.stops) for (const [from, to, b] of [[0, back, mid], [back, lets, last]] as const) { // what a round is short of the square by, let out along it
    const k = (STAY + to) * 4, at = lie(b), dx = at.x - path[k]!, dz = at.z - path[k + 2]!;
    for (let i = STAY + from + 1; i < n; i++) { const by = smoothstep(i - STAY, from + 20, to - 20); path[i * 4]! += dx * by; path[i * 4 + 2]! += dz * by; }
  }
  // Over the hills by a good deal, and never in a hurry to be: the highest within a stretch of its way, then smoothed.
  const HOP = 15, hops = Math.ceil((n - 1) / HOP) + 1, rough = Array.from({ length: hops }, (_, i) => {
    const at = Math.min(n - 1, i * HOP) * 4; let top = 0;
    for (const [dx, dz] of [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]] as const) top = Math.max(top, groundAt(path[at]! + dx, path[at + 2]! + dz));
    return Math.max(HIGH, top + OVER);
  });
  const near = (i: number) => rough[clamp(i, 0, hops - 1)]!, high = rough.map((_, i) => { let sum = 0; for (let k = -2; k <= 2; k++) sum += Math.max(near(i + k - 2), near(i + k - 1), near(i + k), near(i + k + 1), near(i + k + 2)); return sum / 5; });
  for (let i = 0; i < n; i++) {
    const f = i / HOP, a = Math.min(hops - 2, Math.floor(f)), k = smoothstep(f - a, 0, 1);
    path[i * 4 + 1] = high[a]! * (1 - k) + high[a + 1]! * k - (visit.stops ? HANGS.down * slow(i - STAY, visit) : 0);
  }
  return { visit, path };
}

export interface Pose { at: THREE.Vector3; heads: THREE.Vector2; climb: number; bank: number; here: number; /** Metres it swims in a unit of the clock. */ pace: number }
export const newPose = (): Pose => ({ at: new THREE.Vector3(), heads: new THREE.Vector2(0, -1), climb: 0, bank: 0, here: 0, pace: 0 });
/** The most it leans once it has been over the square: somebody may be standing on it. */
const LEANS = 0.6, GENTLY = 0.2;
/** Where it is on `way` at `clock`, which way it goes, how it leans into its turn, and how much of it the haze leaves. */
export function poseAt(clock: number, { visit, path }: Way, out: Pose): Pose {
  const t = clock - visit.at, end = STAY + visit.ends, f = clamp(t + STAY, 0, end - 0.001), i = Math.floor(f), k = f - i, of = (j: number, c: number) => path[clamp(j, 0, end) * 4 + c]!;
  out.at.set(of(i, 0) * (1 - k) + of(i + 1, 0) * k, of(i, 1) * (1 - k) + of(i + 1, 1) * k + (visit.stops ? 2 : 5) * Math.sin(clock * 0.05), of(i, 2) * (1 - k) + of(i + 1, 2) * k);
  const bears = of(i, 3) * (1 - k) + of(i + 1, 3) * k, bend = (j: number) => (of(j + 8, 3) - of(j - 8, 3)) / 16, most = visit.stops ? LEANS + (GENTLY - LEANS) * smoothstep(t, -38, -8) : LEANS;
  out.heads.set(Math.cos(bears), Math.sin(bears));
  out.climb = Math.atan2(of(i + 9, 1) - of(i - 9, 1), 18 * PACE);
  out.bank = clamp((bend(i) * (1 - k) + bend(i + 1) * k) * -26, -most, most);
  out.pace = Math.hypot(of(i + 1, 0) - of(i, 0), of(i + 1, 2) - of(i, 2));
  out.here = smoothstep(Math.min(t + STAY, visit.ends - t), 0, HAZE);
  return out;
}
