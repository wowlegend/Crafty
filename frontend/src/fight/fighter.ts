// fighter.ts: one who fights, from frame to frame: the clock of its own that a blow holds, the move it is in, where that carries it, and
// what its edge meets on the way. Nothing here knows whether it is the hero, a friend or a husk.
import { SHOULDER_M, sweep, type Capsule, type Meeting, type Stand } from './contact.ts';
import { readOne } from './track.ts';
import type { FighterId, Material, Move, Reaction, Vec3 } from './types.ts';

export interface Fighter extends Stand {
  id: FighterId;
  /** Who fights with whom: a blow passes through its own side. */
  side: number;
  /** What a blow can meet of it. */
  shape: readonly Capsule[];
  /** Whom its edge has brushed the skin of and not yet bitten: it counts if nothing deeper comes of the swing. */
  brushed: { who: Fighter; hit: Meeting } | null;
  /** How high over its soles a swing at it is aimed, where that is not its middle. */
  aim?: number;
  /** How little it is moved: 1 a person. */
  mass: number;
  material: Material;
  move: Move | null;
  /** How far into the move, ms. */
  ms: number;
  /** Whom this move has met already. */
  met: Set<FighterId>;
  /** What it means to strike: it turns there while it winds up. */
  target: Fighter | null;
  /** What is left of a hold, ms; and how much its clock creeps on meanwhile. */
  held: number;
  creep: number;
  /** After a hold a blade that bit pulls through faster for a moment, ms. */
  rush: number;
  /** What was struck does not give, and the swing goes back the way it came: how much longer, ms. */
  back: number;
  /** Still to be driven back, metres; it goes fast at first and slower at the end. */
  slide: { x: number; z: number };
  reaction: { kind: Reaction; ms: number; for: number; then?: Move } | null;
  /** How it answers a blow, where its body has a move for it: flinchF, staggerL, knockB... and what comes after: rise, daze. */
  answers: Readonly<Partial<Record<string, Move>>> | null;
  /** The ground speed it walks at, body space. */
  vx: number; vz: number;
  /** Off the ground: how high, and how fast it rises. */
  up: number; vy: number;
  poise: number;
  guard: { up: boolean; since: number };
  dead: boolean;
}

/** A person's body as a blow meets it, `tall` metres high and `wide` across. */
export function person(tall: number, wide: number): Capsule[] {
  return [
    { a: [0, tall * 0.3, 0.04], b: [0, tall * 0.68, 0.06], r: wide * 0.5, part: 'body' },
    { a: [0, tall * 0.8, 0.08], b: [0, tall * 0.9, 0.08], r: wide * 0.36, part: 'head' },
    { a: [0, 0.15, 0], b: [0, tall * 0.3, 0], r: wide * 0.42, part: 'legs' },
  ];
}

export function makeFighter(id: FighterId, side: number, o: Partial<Fighter> = {}): Fighter {
  return {
    id, side, x: 0, y: 0, z: 0, yaw: 0, shape: person(1.8, 0.62), mass: 1, material: 'flesh', move: null, ms: 0, met: new Set(), brushed: null, target: null,
    held: 0, creep: 0, rush: 0, back: 0, slide: { x: 0, z: 0 }, reaction: null, answers: null, vx: 0, vz: 0, up: 0, vy: 0, poise: 0, guard: { up: false, since: 1e9 }, dead: false, ...o,
  };
}

/** How long a blow of each force holds the two who meet, ms. */
export { HOLD_MS } from './holds.ts';
/** What a move's air is like to the ear (audio/fightSound.ts), and when it begins, ms into it: it is loudest as the edge arrives. */
export const airOf = (m: Move) => ({ weight: m.held === 3 ? 'full' : m.held ? 'charged' : m.blow.force >= 4 ? 'heavy' : 'light', from: Math.max(0, (m.live[0]?.[0] ?? 0) - 70) }) as const;
/** Someone held creeps on at this share of their speed: a blade in what it cut, not a stopped film. */
const CREEP = 0.05;
/** A blade stops this far in, as a share of the body's own thickness: stopped at the skin it looks as if it had hit a wall. */
const BITE = 0.5;
const RUSH_MS = 90, RUSH = 1.35;
/** How long a swing goes back off what it cannot cut, and how fast at first: a blade springs off stone quicker than any arm brings it down. */
export const BACK_MS = 230;
const BACK = 1.7;

/** Holds `f` for `ms`. A longer hold already in force stands. */
export function hold(f: Fighter, ms: number, creep = CREEP) {
  if (ms <= f.held) return;
  f.held = ms;
  f.creep = creep;
}
/** `dt` seconds of the world as `f` has them; `slow` is how much time is slowed besides. A hold runs on the world's own time. */
export function fighterDelta(f: Fighter, dt: number, slow = 1) {
  const ms = dt * 1000 * (f.held > 0 ? 1 : slow);
  if (f.held <= 0) {
    if (f.rush <= 0) return ms / 1000;
    const r = Math.min(f.rush, ms);
    f.rush -= ms;
    return (r * RUSH + (ms - r)) / 1000;
  }
  const h = Math.min(f.held, ms);
  f.held -= ms;
  if (f.held <= 0) { f.held = 0; f.rush = RUSH_MS; }
  return (h * f.creep + (ms - h) * slow) / 1000;
}

export const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

export function begin(f: Fighter, m: Move, target: Fighter | null = f.target) {
  f.move = m; f.ms = 0; f.back = 0; f.met.clear(); f.brushed = null; f.target = target;
}

/** How much longer than it was performed a step may be, and how far the body is carried on top of that before it strikes, m. */
const STRETCH = 2.6, LUNGE_M = 1.5;

/** How near a move likes to have its target when it lands: where its edge is furthest ahead, well into the near side of them.
 *  Leaned down at a low one (`tilt`) it goes less far, and a short blade hardly ahead of the feet. */
function reachOf(m: Move, t: Fighter, tilt = 0) {
  let ahead = 0;
  const down = Math.min(0, tilt);
  const from = m.live[0][0], to = m.live[m.live.length - 1][1], on = m.edge[0] + (m.edge[1] - m.edge[0]) * 0.65, c = Math.cos(down), s = Math.sin(down);
  for (const k of m.path) if (k[0] >= from && k[0] <= to) ahead = Math.max(ahead, (k[3] + k[6] * on) * c - (k[2] + k[5] * on - SHOULDER_M) * s);
  return Math.max(0.55 + down * 0.4, ahead) + (t.shape[0]?.r ?? 0.3) * 0.45;
}

const _was: Stand = { x: 0, y: 0, z: 0, yaw: 0 };

/**
 * One frame of `f`: `dt` of the world's seconds. `others`: whom it might meet. Every meeting goes to `onMeet`, at the instant it happens:
 * the blade is stopped there, not a frame later.
 */
export function stepFighter(f: Fighter, dt: number, others: readonly Fighter[], onMeet: (f: Fighter, whom: Fighter, m: Meeting) => void, slow = 1): number {
  const own = fighterDelta(f, dt, slow), ms = own * 1000;
  if (f.reaction) { f.reaction.ms += ms; if (f.reaction.ms >= f.reaction.for) f.reaction = null; }
  f.guard.since += ms;
  if (own <= 0) return 0;
  // Driven back.
  const k = 1 - Math.exp(-9 * own);
  f.x += f.slide.x * k; f.z += f.slide.z * k;
  f.slide.x -= f.slide.x * k; f.slide.z -= f.slide.z * k;
  const c = Math.cos(f.yaw), n = Math.sin(f.yaw);
  if (!f.move) { f.x += (f.vx * c + f.vz * n) * own; f.z += (f.vz * c - f.vx * n) * own; }
  const m = f.move;
  if (!m) { f.back = 0; return own; }
  if (f.back > 0) {
    f.ms = Math.max(0, f.ms - ms * BACK * (f.back / BACK_MS));
    f.back -= ms;
    if (f.back <= 0) { f.back = 0; f.move = null; }
    return own;
  }
  const t = f.target && !f.target.dead ? f.target : null;
  Object.assign(_was, { x: f.x, y: f.y, z: f.z, yaw: f.yaw });
  const from = f.ms, to = Math.min(m.end, from + ms), live0 = m.live[0]?.[0] ?? 0;
  if (t && from < (m.live.length ? live0 : m.end)) {
    const want = Math.atan2(t.x - f.x, t.z - f.z), d = wrap(want - f.yaw), most = m.turn * own;
    f.yaw = wrap(f.yaw + Math.max(-most, Math.min(most, d)));
  }
  // The step: as far as the move goes, but never through the target, and further to one just out of reach.
  let go = readOne(m.step, to) - readOne(m.step, from);
  if (t && m.live.length) {
    const gap = Math.hypot(t.x - f.x, t.z - f.z), lands = m.live[m.live.length - 1]?.[1] ?? m.end, left = readOne(m.step, lands) - readOne(m.step, from), want = gap - reachOf(m, t, f.tilt);
    if (go > 0) go *= left > 1e-3 ? Math.max(want < 0 ? 0 : 0.15, Math.min(from < lands ? STRETCH : 1, want / left)) : want < 0 ? 0 : 1;
    const short = want - Math.max(0, left) * STRETCH;
    if (short > 0 && from < live0) go += Math.min(short, LUNGE_M) * Math.min(1, (to - from) / (live0 - from));
  }
  const side = m.aside ? readOne(m.aside, to) - readOne(m.aside, from) : 0;
  f.x += Math.sin(f.yaw) * go + Math.cos(f.yaw) * side; f.z += Math.cos(f.yaw) * go - Math.sin(f.yaw) * side;
  f.ms = to;
  // A swing leaned down at a small one is told by eye no nearer than this, whichever hero's arms are longer.
  const kind = 0.1 + Math.max(0, -(f.tilt ?? 0) - 0.4) * 0.2;
  for (const [a, b] of m.live) {
    if (to < a || from >= b) continue;
    let first: { hit: Meeting; who: Fighter } | null = null;
    for (const o of others) {
      if (o === f || o.side === f.side || o.dead || f.met.has(o.id)) continue;
      const at = { x: o.x, y: o.y + o.up, z: o.z, yaw: o.yaw }, meets = (deep: number) => sweep(m.path, m.edge, Math.max(a, from), Math.min(b, to), _was, f, o.shape, at, kind, deep);
      const hit = meets(BITE);
      if (hit && (!first || hit.ms < first.hit.ms)) first = { hit, who: o };
      else if (!hit && !f.brushed) { const skin = meets(1); if (skin) f.brushed = { hit: skin, who: o }; }
    }
    if (!first && to >= b && f.brushed && !f.met.has(f.brushed.who.id) && !f.brushed.who.dead) first = { who: f.brushed.who, hit: { ...f.brushed.hit, ms: to } };
    if (first) {
      f.met.add(first.who.id);
      f.ms = first.hit.ms;
      onMeet(f, first.who, first.hit);
    }
  }
  if (f.ms >= m.end && f.move === m) {
    const then = f.reaction?.then;
    if (then) { begin(f, then, null); f.reaction!.then = undefined; } else f.move = null;
  }
  return own;
}

/** Two who face each other keep this much between their middles, metres: a blade needs its room, and so does the eye. */
const ROOM = 1.02;
/** Nobody stands in anybody: whoever weighs less gives more way, and one who is held gives none. */
export function keepApart(all: readonly Fighter[], dt: number) {
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (a.dead || b.dead || Math.abs(a.y + a.up - b.y - b.up) > 1.4) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3, over = ROOM - d;
    if (over <= 0) continue;
    const k = Math.min(over, over * 14 * dt), wa = a.held > 0 ? 0 : b.mass, wb = b.held > 0 ? 0 : a.mass, w = wa + wb;
    if (w <= 0) continue;
    a.x -= (dx / d) * k * (wa / w); a.z -= (dz / d) * k * (wa / w);
    b.x += (dx / d) * k * (wb / w); b.z += (dz / d) * k * (wb / w);
  }
}

/** The way `dir` (world) goes in `f`'s own space. */
export function inBody(f: Stand, dir: Vec3): Vec3 {
  const c = Math.cos(f.yaw), n = Math.sin(f.yaw);
  return { x: dir.x * c - dir.z * n, y: dir.y, z: dir.x * n + dir.z * c };
}
/** The way `dir` goes as a view that looks along `yaw` has it: x right, y up, z ahead. */
export function inView(yaw: number, dir: Vec3): Vec3 {
  const b = inBody({ x: 0, y: 0, z: 0, yaw }, dir);
  return { x: -b.x, y: b.y, z: b.z };
}
/** The world point `p` in `f`'s own space. */
export const toBody = (f: Stand, p: Vec3): Vec3 => inBody(f, { x: p.x - f.x, y: p.y - f.y, z: p.z - f.z });
