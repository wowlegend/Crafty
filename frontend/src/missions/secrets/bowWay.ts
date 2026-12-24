// bowWay.ts: where a rainbow stands (bow.ts), and how it takes whoever steps into its foot over to the other. Pure: worked out from the world's seed,
// the day and the land, so every friend sees the same one and rides the same.
import type { Flat, Point } from '../../types/place.ts';
import { CYCLE_UNITS } from '../../game/dayNight.ts';
import { PLANS, planFor } from '../../game/weather.ts';
import { sunArcDirection, type Dir } from '../../render/sunArc.ts';

export interface Bow { key: string; /** Its feet, on the ground, and how high its crown is over the line between them. */ a: Point; b: Point; high: number; /** One ride, seconds. */ secs: number }
/** What the land says of a place: null where no foot may stand, or else its height. `open` asks for one clear of the woods. */
export type Footing = (x: number, z: number, open: boolean) => number | null;

/** One bow at most to a square this wide, metres, and none of those this near home, which has its own. */
const CELL_M = 1100, HOME_M = 800;
/** How long one stands: from when the storm is out of the air, and until when at the latest, shares of a day. The sky's own spell is over in a
 *  minute; this one is there to be reached. */
const FROM = 0.07, LASTS = 0.34, LATEST = 0.57, EASE = 0.04;
const MPS = 25, TRIES = 16, HOME_TRIES = 48;
/** Where the sun stands at noon (render/colourScript.ts): a bow stands over against it. */
const NOON: Readonly<Dir> = [-55, 50, -52];

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
function dice(seed: number, day: number, i: number, j: number) {
  let h = (seed ^ Math.imul(day + 7, 0x9e3779b1) ^ Math.imul(i, 0x85ebca6b) ^ Math.imul(j, 0xc2b2ae35)) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; h = (h ^ (h >>> 15)) >>> 0; return h / 4294967296; };
}
/** When a day's bows begin to show, a share of the day, or null for a day with none. */
export function clears(seed: number, day: number): number | null {
  const spell = PLANS[planFor(seed, day)].spells.find(([, kind]) => kind === 'clearing');
  return spell ? spell[0] : null;
}
export const dayOf = (gameTime: number) => Math.floor(gameTime / CYCLE_UNITS);
/** How plainly a bow stands at `gameTime`, 0 to 1. */
export function shows(seed: number, gameTime: number): number {
  const day = dayOf(gameTime), from = clears(seed, day);
  if (from === null) return 0;
  const f = gameTime / CYCLE_UNITS - day, ends = Math.min(LATEST, from + LASTS);
  return smooth((f - from - FROM) / EASE) * smooth((ends - f) / EASE);
}

/** Where on it `u` is, 0 at one foot and 1 at the other. */
export function onBow(q: Bow, u: number, out: Point = { x: 0, y: 0, z: 0 }): Point {
  const k = (1 - Math.cos(Math.PI * u)) / 2;
  out.x = q.a.x + (q.b.x - q.a.x) * k; out.z = q.a.z + (q.b.z - q.a.z) * k;
  out.y = q.a.y + (q.b.y - q.a.y) * k + Math.sin(Math.PI * u) * q.high;
  return out;
}

function stand(key: string, mid: Flat, away: Flat, half: number, open: boolean, foot: Footing): Bow | null {
  const [ax, az, bx, bz] = [mid.x - away.z * half, mid.z + away.x * half, mid.x + away.z * half, mid.z - away.x * half], ay = foot(ax, az, open), by = ay === null ? null : foot(bx, bz, open);
  if (ay === null || by === null) return null;
  return { key, a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, high: half * 0.82, secs: 0 };
}
/** The bows of a day about a place: home's own, and one to a square of the land. `ground` is the land's height, for a bow to clear it. Asking the land is
 *  slow where nobody has been, so this stops after every try, and whoever calls goes on as they have time. */
export function* bowsNear(seed: number, day: number, home: Flat, at: Flat, reach: number, foot: Footing, ground: (x: number, z: number) => number): Generator<undefined, Bow[], undefined> {
  const from = clears(seed, day);
  if (from === null) return [];
  const [sx, , sz] = sunArcDirection(NOON, Math.min(from + LASTS / 2, 0.46)), l = Math.hypot(sx, sz), over = Math.atan2(-sx / l, -sz / l);
  function* make(key: string, roll: () => number, tries: number, place: (turn: number) => Flat): Generator<undefined, Bow | null, undefined> {
    for (let i = 0; i < tries; i++) {
      yield;
      const turn = over + (roll() - 0.5) * (0.4 + i * 0.09), away = { x: Math.sin(turn), z: Math.cos(turn) }, q = stand(key, place(turn), away, 150 + roll() * 70, i < tries * 0.7, foot);
      if (!q) continue;
      // Over every hill between its feet, and no higher than it is wide.
      const p: Point = { x: 0, y: 0, z: 0 };
      let need = q.high;
      for (let u = 0.12; u < 0.885; u += 0.04) { onBow(q, u, p); const bare = p.y - Math.sin(Math.PI * u) * q.high; need = Math.max(need, (ground(p.x, p.z) + 14 - bare) / Math.sin(Math.PI * u)); }
      if (need > 300) continue;
      q.high = need;
      let long = 0;
      const was = onBow(q, 0), is: Point = { x: 0, y: 0, z: 0 };
      for (let k = 1; k <= 24; k++) { onBow(q, k / 24, is); long += Math.hypot(is.x - was.x, is.y - was.y, is.z - was.z); Object.assign(was, is); }
      q.secs = long / MPS;
      return q;
    }
    return null;
  }
  const out: Bow[] = [], keep = (q: Bow | null) => { if (q && Math.hypot((q.a.x + q.b.x) / 2 - at.x, (q.a.z + q.b.z) / 2 - at.z) < reach) out.push(q); };
  if (Math.hypot(home.x - at.x, home.z - at.z) < reach + 400) {
    const roll = dice(seed, day, 0x5e1f, 0);
    keep(yield* make(`${day}:home`, roll, HOME_TRIES, (turn) => { const far = 200 + roll() * 110; return { x: home.x + Math.sin(turn) * far, z: home.z + Math.cos(turn) * far }; }));
  }
  const cell = (v: number) => Math.floor(v / CELL_M);
  for (let i = cell(at.x - reach); i <= cell(at.x + reach); i++) for (let j = cell(at.z - reach); j <= cell(at.z + reach); j++) {
    const roll = dice(seed, day, i, j), mid = { x: (i + 0.3 + 0.4 * roll()) * CELL_M, z: (j + 0.3 + 0.4 * roll()) * CELL_M };
    if (Math.hypot(mid.x - home.x, mid.z - home.z) < HOME_M || Math.hypot(mid.x - at.x, mid.z - at.z) > reach + 250) continue;
    keep(yield* make(`${day}:${i}:${j}`, roll, TRIES, () => ({ x: mid.x + (roll() - 0.5) * 240, z: mid.z + (roll() - 0.5) * 240 })));
  }
  return out;
}

/** The foot `p` stands in, or null: 0 or 1, the way along it. */
export function footAt(q: Bow, p: Readonly<Point>, within: number): 0 | 1 | null {
  for (const [foot, u] of [[q.a, 0], [q.b, 1]] as const) if (Math.hypot(p.x - foot.x, p.z - foot.z) < within && p.y - foot.y > -4 && p.y - foot.y < 9) return u;
  return null;
}
const _p: Point = { x: 0, y: 0, z: 0 }, _q: Point = { x: 0, y: 0, z: 0 };
const FASTEST = 55;
/** How far a rider is from where they should be `t` seconds after they stepped in, metres. */
export const astray = (q: Bow, from: 0 | 1, t: number, p: Readonly<Point>) => { const k = along(q, t), a = onBow(q, from ? 1 - k : k, _p); return Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z); };
/** How far along a rider is `t` seconds after they stepped in: gently off, and gently down. */
export const along = (q: Bow, t: number) => { const k = Math.min(1, Math.max(0, t / q.secs)); return k + (Math.sin(2 * Math.PI * k) * -0.04); };
/** How a rider who came in at foot `from` goes `t` seconds later, m/s; they stand `UP` over it. */
export function borneAlong(q: Bow, from: 0 | 1, t: number, p: Readonly<Point>, out: Point): Point {
  const way = (s: number) => { const k = along(q, s); return from ? 1 - k : k; }, a = onBow(q, way(t), _p), b = onBow(q, way(t + 0.2), _q);
  out.x = (b.x - a.x) * 5 + (a.x - p.x) * 2; out.y = (b.y - a.y) * 5 + (a.y + 1.6 - p.y) * 2; out.z = (b.z - a.z) * 5 + (a.z - p.z) * 2;
  const v = Math.hypot(out.x, out.y, out.z);
  if (v > FASTEST) { const k = FASTEST / v; out.x *= k; out.y *= k; out.z *= k; }
  return out;
}
