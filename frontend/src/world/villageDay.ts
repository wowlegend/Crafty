// villageDay.ts: the four neighbours' day. Each works at their post, and by the clock of one round (world/hubErrands.ts) walks to the
// fire, the gate or the flowers, does something there, and walks home. A neighbour walks as a person does: turns first, picks up
// speed, slows before they stop. They stop for a player who comes up, come back when one waits at their post, and stay home at
// night and while they have a word of the story to give. Written into the entity each frame; allocates nothing once a way is laid.
import { CHEERS_M, ERRANDS, ROUND_S, type Errand } from './hubErrands.ts';
import type { NeighbourRole } from './hubLayout.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';

/** How near a player is greeted: at rest, and on the way somewhere. */
const GREET_M = 4, PASS_M = 2.6;
/** How long one on their way stands for a player who says nothing, seconds; it is whole again once they part. */
const PATIENCE_S = 7, PART_M = 6;
/** A player this near a post is there for who keeps it. */
const AT_POST_M = 6;
/** From a bench to one's feet, seconds (the body's own move: render/folk.ts). */
const RISE_S = 1.9;
const PACE: Readonly<Record<NeighbourRole, number>> = { smith: 1.4, merchant: 1.3, guide: 1.1, healer: 1.15 };
const HURRY = 1.35;
/** How far off a way ahead one stands and turns before setting out, and an offset too small to move the feet for, radians. */
const TURN_FIRST = 0.75, NEAR_ENOUGH = 0.3;

/** Whom each one goes to meet. */
export const MEETS: Readonly<Partial<Record<NeighbourRole, NeighbourRole>>> = Object.fromEntries(Object.entries(ERRANDS).flatMap(([role, all]) => all.flatMap((x) => (x.with ? [[role, x.with]] : []))));

interface Way { x: Float32Array; z: Float32Array; far: Float32Array; long: number }
export interface Day {
  errand: Errand | null; way: Way | null;
  /** How far along it, metres; the pace now, and which way along it that goes. */
  s: number; v: number; dir: 1 | -1;
  spin: number; turning: boolean; patience: number; rising: number;
  /** Something keeps them at their post. */
  held: boolean;
  /** The ground where they stand, and how far they have come since it was asked. */
  floor: number; gone: number;
}
export const makeDay = (): Day => ({ errand: null, way: null, s: 0, v: 0, dir: 1, spin: 0, turning: false, patience: PATIENCE_S, rising: 0, held: false, floor: NaN, gone: Infinity });

const ways = new Map<Errand, Way>();
/** A way with its corners rounded as someone walks them. @internal */
export function wayOf(e: Errand): Way {
  let w = ways.get(e);
  if (w) return w;
  let p = e.way;
  for (let k = 0; k < 2; k++) {
    const q: (readonly [number, number])[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      if (i > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  const far = new Float32Array(p.length);
  for (let i = 1; i < p.length; i++) far[i] = far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  w = { x: Float32Array.from(p, (v) => v[0]), z: Float32Array.from(p, (v) => v[1]), far, long: far[far.length - 1] };
  ways.set(e, w);
  return w;
}

/** The place `s` metres along a way. @internal */
export function alongInto(out: Flat, w: Way, s: number): Flat {
  let i = 0;
  while (i < w.far.length - 2 && w.far[i + 1] < s) i++;
  const u = Math.min(1, Math.max(0, (s - w.far[i]) / Math.max(1e-6, w.far[i + 1] - w.far[i])));
  out.x = w.x[i] + (w.x[i + 1] - w.x[i]) * u;
  out.z = w.z[i] + (w.z[i + 1] - w.z[i]) * u;
  return out;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const _at = { x: 0, z: 0 };

export interface Asked {
  /** The round's clock, seconds, and the step; and every player in this world, for they are in one place on every friend's screen. */
  t: number; dt: number; isDay: boolean; people: readonly (Flat & { alive?: boolean })[];
  /** They have a word of the story to give: they wait for it at their post. */
  waits: boolean;
  /** A card or a panel of someone's is open. */
  talks: boolean;
  /** Since when they cheer for whoever held the night, world ms (world/villageCheer.ts). */
  cheers?: number | null;
  /** The one they go to meet, if this world has them yet. */
  mate?: { e: Mob; day: Day } | undefined;
}

/** One frame of neighbour `e`'s day: where they stand, which way they face, what they do. */
export function stepDay(day: Day, e: Mob, { t, dt, isDay, people, waits, talks, mate, cheers = null }: Asked): void {
  const role = e.role!, at = ((t % ROUND_S) + ROUND_S) % ROUND_S;
  let near = Infinity, called = false, player: Flat | null = null;
  for (const p of people) {
    if (p.alive === false) continue;
    const d = Math.hypot(p.x - e.position.x, p.z - e.position.z);
    if (d < near) { near = d; player = p; }
    called ||= Math.hypot(p.x - e.homeX!, p.z - e.homeZ!) < AT_POST_M;
  }
  day.held = waits || called;
  let due: Errand | null = null;
  // One who has been kept sets out late, but not so late that they would only turn round again.
  if (isDay && !day.held) for (const x of ERRANDS[role]) if (at >= x.from && at < (day.errand === x ? x.to : (x.from + x.to) / 2) && (!x.with || (mate && !mate.day.held))) due = x;

  if (!day.errand && due && near > GREET_M) { day.errand = due; day.way = wayOf(due); day.s = 0; }
  const { errand, way } = day, long = way?.long ?? 0;
  const goal = errand && errand === due ? long : 0, rests = Math.abs(goal - day.s) < 1e-3;
  if (errand && rests && goal === 0) { day.errand = day.way = null; }

  // Up from the bench before they go.
  if (e.doing === 'sit' && !(rests && goal > 0)) day.rising = RISE_S;
  day.rising = Math.max(0, day.rising - dt);

  if (near > PART_M || talks) day.patience = PATIENCE_S;
  const hail = cheers !== null && rests && near < CHEERS_M;
  if (hail) { e.plays = 'cheer'; e.playsFrom = cheers; }
  e.met = hail || (near < (rests ? GREET_M : PASS_M) && (rests || day.patience > 0));
  if (e.met && !rests) day.patience -= dt;

  let face = e.facing ?? 0, max = 2.6;
  const seated = e.doing === 'sit' || day.rising > 0;
  if (way && !rests) {
    if (day.v < 0.05) day.dir = goal > day.s ? 1 : -1;
    const left = Math.abs(goal - day.s), wrongWay = (goal > day.s ? 1 : -1) !== day.dir;
    alongInto(_at, way, Math.min(way.long, Math.max(0, day.s + day.dir * 0.4)));
    const dx = _at.x - e.position.x, dz = _at.z - e.position.z;
    face = dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, dz) : e.rotation;
    const off = Math.abs(wrap(face - e.rotation)), pace = PACE[role] * (called ? HURRY : 1);
    const want = e.met || seated || wrongWay || (day.v < 0.2 && off > TURN_FIRST) ? 0 : Math.min(pace * (1 - 0.5 * Math.min(1, off)), Math.sqrt(3 * left) + 0.05);
    day.v += Math.max(-3.4 * dt, Math.min(2.4 * dt, want - day.v));
    if (day.v > 0.3) max = 3.4;
    day.gone += day.v * dt;
    day.s = Math.min(way.long, Math.max(0, day.s + day.dir * Math.min(day.v * dt, wrongWay ? Infinity : left)));
    alongInto(_at, way, day.s);
    e.position.x = _at.x;
    e.position.z = _at.z;
  } else {
    day.v = 0;
    if (errand && goal > 0) face = Math.atan2(errand.at[0] - e.position.x, errand.at[1] - e.position.z);
  }
  // One about to sit keeps the bench behind them, whoever comes up.
  if (e.met && player && !seated && day.v < 0.2 && !(errand?.does === 'sit' && rests)) face = Math.atan2(player.x - e.position.x, player.z - e.position.z);

  // The feet move for a turn worth making; the head does the rest (render/characterInstance.ts lookAt).
  const off = seated ? 0 : wrap(face - e.rotation);
  if (day.v > 0.2 || Math.abs(off) > NEAR_ENOUGH) day.turning = true;
  else if (Math.abs(off) < 0.02) day.turning = false;
  const spin = day.turning ? Math.max(-max, Math.min(max, off * 5)) : 0;
  day.spin += Math.max(-16 * dt, Math.min(16 * dt, spin - day.spin));
  // Never past where they turn to, however long the frame.
  const by = day.spin * dt, over = by * off > 0 && Math.abs(by) > Math.abs(off);
  e.rotation += over ? off : by;
  if (over) day.spin = 0;
  e.toward = e.rotation + (over ? 0 : off - by);

  // Nobody talks to the air: the first to come waits for the other.
  const alone = !!errand?.with && !(mate && Math.hypot(mate.e.position.x - errand.at[0], mate.e.position.z - errand.at[1]) < 0.5);
  e.doing = !rests || day.turning ? undefined : errand && goal > 0 ? (alone ? undefined : errand.does) : isDay ? 'work' : undefined;
}
