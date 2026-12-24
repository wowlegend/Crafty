// moves.ts — what the giant does, as numbers: every act's length, when it strikes and where, and how its body stands at any
// moment of it. Pure, and one clock and one state give one answer, so every friend's browser holds the same giant
// (.claude/rules/coop.md 11): the leader's brain (brain.ts) picks the acts, and each browser dodges them for its own player.
//
// THE ARENA'S FRAME: metres from the middle of the island, y over its sand, the axes the world's own. A `Stand` is where the
// giant's middle is and which way its face looks, 0 down +z. Arms are said in the STANCE'S frame: from its middle on the sand,
// x to its left, z ahead.
import type { V3 } from '../../game/movingGround.ts';
import type { Trick } from './tiers.ts';
import { ARMS, STAND, shellTop } from './plan.ts';

export type Act = 'rise' | 'stand' | 'walk' | 'slam' | 'sweep' | 'stomp' | 'volley' | 'beam' | 'storm' | 'buck' | 'swat' | 'reel' | 'topple' | 'settle';
export interface Flat { x: number; z: number }
export interface Stand extends Flat { yaw: number }

/** The fight as every browser has it, the store's `giantFight`: null while it sleeps. Plain, replaced and never mutated. */
export interface Fight {
  /** The leader's world clock as this was written: a friend's browser reads its own offset off it. */
  now: number;
  /** Giants beaten before this one (tiers.ts), and how fast its acts run. */
  tier: number; speed: number;
  /** How many acts it has begun: the seed of what it picks. */
  n: number;
  act: Act;
  /** The leader's world ms the act began, and its length in seconds at speed 1. */
  from: number; len: number;
  at: Stand; to: Stand;
  /** Where it strikes: the arena's frame, but the shell's own for a swat. */
  aim: Flat | null;
  /** The marks of a volley or a storm, or the two ends of a beam's line. */
  spots: readonly Flat[];
  /** Which claw: 0 its left, 1 its right. */
  arm: 0 | 1;
  /** The crystal that is next, 3 the great one and 4 for none left, and what is left of its crust and of it, in blows. */
  crystal: number; crust: number; hp: number; full: number;
  /** What is left of each barnacle, none for one that is a vent now; and of a claw stuck in the sand. */
  buds: readonly number[]; claw: number;
  /** The count of acts when a blow to its eyes last put it off. */
  wink: number;
  /** A grown pup has the claw in its teeth. */
  held: boolean;
}

/** Seconds into an act that its parts come at. */
export const BEAT = {
  rise: { shake: 0.2, up: 1.9, stood: 4.3, roar: 4.7, heave: 5.5, len: 7.2 },
  slam: { up: 0.75, hit: 1.25, loose: 4.4, len: 5.4 },
  sweep: { back: 0.8, from: 1.25, to: 2.35, len: 3.3 },
  stomp: { up: 1.0, hit: 1.35, rise: 4.4, len: 5.4 },
  volley: { first: 0.95, every: 0.24, fly: 1.35, rest: 0.9 },
  beam: { warn: 1.25, run: 1.7, len: 3.7 },
  storm: { first: 1.5, every: 0.22, rest: 0.8 },
  buck: { low: 1.05, throw: 1.2, len: 2.5 },
  swat: { up: 0.8, hit: 1.5, off: 2.1, len: 3.1 },
  reel: { throw: 1.35, len: 3.0 },
  topple: { down: 0.55, rise: 6.6, len: 8 },
  settle: { down: 1.6, flat: 5.2, open: 5.6, wide: 7.2, len: 7.6 },
} as const;
/** How far each reaches, metres: the marks on the sand are drawn at these too. */
export const REACH = {
  slam: 5.6, claw: 34, sweepIn: 31, sweepOut: 47, crush: 27.5, wave: 0.9, waveOut: 78, waveMps: 21, waveFrom: 27, waveHigh: 0.75,
  rock: 4.2, bolt: 3.4, beam: 1.9, swat: 3.6,
} as const;
export const WALK_MPS = 4.2, TURN_RPS = 0.62;
/** How near the middle of the island its own middle stays: its feet keep to the flat. */
export const LEASH = 17;

const TAU = Math.PI * 2;
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** 0 before `a`, 1 after `b`, eased between. */
export const rise = (s: number, a: number, b: number): number => { const k = clamp((s - a) / (b - a || 1e-6), 0, 1); return k * k * (3 - 2 * k); };
/** The same, falling faster and faster, as a blow does. */
const drop = (s: number, a: number, b: number): number => { const k = clamp((s - a) / (b - a || 1e-6), 0, 1); return k * k * k; };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Seconds into its act at the leader's clock `t`. */
export const into = (f: Fight, t: number): number => Math.max(0, (t - f.from) / 1000) * f.speed;
export const over = (f: Fight, t: number): boolean => into(f, t) >= f.len;
/** When a stuck claw comes loose: later in a pup's teeth. */
export const looseAt = (f: Fight): number => f.len - (BEAT.slam.len - BEAT.slam.loose);
/** Whether the claw is in the sand: something to run up, or to strike. */
export const clawDown = (f: Fight, s: number): boolean => f.act === 'slam' && s >= BEAT.slam.hit && s < looseAt(f);

/** Where its middle is, and its heading, `s` seconds into the act. */
export function standAt(f: Fight, s: number, out: Stand = { x: 0, z: 0, yaw: 0 }): Stand {
  const k = f.act === 'walk' ? clamp((s - 0.15) / Math.max(0.1, f.len - 0.3), 0, 1) : f.act === 'settle' ? rise(s, 0, BEAT.settle.flat) : 0;
  out.x = mix(f.at.x, f.to.x, k); out.z = mix(f.at.z, f.to.z, k);
  out.yaw = f.at.yaw + wrap(f.to.yaw - f.at.yaw) * k;
  return out;
}
/** A point of the arena in the stance's frame, and back. */
export const toStance = (p: Flat, at: Stand): Flat => { const x = p.x - at.x, z = p.z - at.z, c = Math.cos(at.yaw), n = Math.sin(at.yaw); return { x: x * c - z * n, z: x * n + z * c }; };
export const fromStance = (p: Flat, at: Stand): Flat => { const c = Math.cos(at.yaw), n = Math.sin(at.yaw); return { x: at.x + p.x * c + p.z * n, z: at.z - p.x * n + p.z * c }; };

/** Where an arm that strikes joins the body, in the stance's frame. */
export const shoulder = (arm: 0 | 1): Flat => ({ x: arm ? -15 : 15, z: 19.5 });
/** Which way off its line is out from under the claw that falls on `f.aim`, for `p` in the arena's frame, and whether it falls on them:
 *  it lies aslant, and from ten metres behind its tip on there is room under it. */
export function underClaw(f: Fight, p: Flat): { x: number; z: number; under: boolean } {
  const from = fromStance(shoulder(f.arm), f.at), to = f.aim!, dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const x = to.x - p.x, z = to.z - p.z, back = x * ux + z * uz, aside = z * ux - x * uz, k = aside < 0 ? -1 : 1;
  return { x: uz * k, z: -ux * k, under: back > 0 && back < 10 && Math.abs(aside) < 3.4 };
}

/** A strike that lands on one spot at one moment, for the mark that warns of it: `lead` seconds from the warning to the blow. */
export interface Mark { kind: 'slam' | 'rock' | 'bolt'; x: number; z: number; r: number; at: number; lead: number }
export function marksOf(f: Fight, out: Mark[] = []): Mark[] {
  out.length = 0;
  if (f.act === 'slam' && f.aim) out.push({ kind: 'slam', x: f.aim.x, z: f.aim.z, r: REACH.slam, at: BEAT.slam.hit, lead: BEAT.slam.hit });
  if (f.act === 'volley') f.spots.forEach((p, i) => out.push({ kind: 'rock', x: p.x, z: p.z, r: REACH.rock, at: BEAT.volley.first + i * BEAT.volley.every + BEAT.volley.fly, lead: BEAT.volley.fly }));
  if (f.act === 'storm') f.spots.forEach((p, i) => out.push({ kind: 'bolt', x: p.x, z: p.z, r: REACH.bolt, at: boltAt(i), lead: 1.2 }));
  return out;
}
export const volleyLen = (n: number): number => BEAT.volley.first + n * BEAT.volley.every + BEAT.volley.fly + BEAT.volley.rest;
/** When a storm's `i`th bolt comes down: two together, for one after another they lit the whole view five times a second. */
export const boltAt = (i: number): number => BEAT.storm.first + (i - (i % 2)) * BEAT.storm.every;
export const stormLen = (n: number): number => BEAT.storm.first + n * BEAT.storm.every + BEAT.storm.rest;
/** Where the beam meets the sand `s` seconds in, or null while it is not lit. */
export function beamAt(f: Fight, s: number): Flat | null {
  const [a, b] = f.spots;
  if (f.act !== 'beam' || !a || !b || s < BEAT.beam.warn || s > BEAT.beam.warn + BEAT.beam.run) return null;
  const k = (s - BEAT.beam.warn) / BEAT.beam.run;
  return { x: mix(a.x, b.x, k), z: mix(a.z, b.z, k) };
}
/** How far out the stomp's wave has run, or null when there is none. */
export function waveAt(f: Fight, s: number): number | null {
  if (f.act !== 'stomp' || s < BEAT.stomp.hit) return null;
  const r = REACH.waveFrom + (s - BEAT.stomp.hit) * REACH.waveMps;
  return r < REACH.waveOut ? r : null;
}
/** The claws' bearing in a sweep, from the face, radians out to each side: they close from the flanks to the front. */
export function sweepAt(f: Fight, s: number): number | null {
  if (f.act !== 'sweep' || s < BEAT.sweep.from || s > BEAT.sweep.to) return null;
  return mix(1.75, -0.12, rise(s, BEAT.sweep.from, BEAT.sweep.to));
}

export interface ArmPose {
  /** The wrist, and which way the claw points from it and its broad side faces; where the elbow leans. */
  wrist: V3; dir: V3; broad: V3; elbow: V3;
  /** The claw: 0 shut, 1 gaping. */
  open: number;
}
export interface Pose extends Stand {
  /** The rim over the sand; nose down and leaning to its left, radians. */
  y: number; pitch: number; roll: number;
  arms: [ArmPose, ArmPose];
  /** How deep the legs and claws are under the sand, 0 to 1. */
  sunk: number;
  eyes: number; heat: number; look: number; mouth: number; crown: number;
  /** How hard it all shudders, metres. */
  shudder: number;
  /** How fast the body takes the pose up, per second. */
  quick: number;
}
/** From the wrist to the claw's tip, near enough. */
const CLAW_M = ARMS[0]!.claw - 0.3;
const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
const arm = (): ArmPose => ({ wrist: v3(), dir: v3(), broad: v3(), elbow: v3(), open: 0 });
export const makePose = (): Pose => ({ x: 0, z: 0, yaw: 0, y: 0, pitch: 0, roll: 0, arms: [arm(), arm()], sunk: 1, eyes: 0, heat: 0, look: 0, mouth: 0, crown: 0, shudder: 0, quick: 6 });

const put = (v: V3, x: number, y: number, z: number): void => { v.x = x; v.y = y; v.z = z; };
const blend = (v: V3, x: number, y: number, z: number, k: number): void => { v.x = mix(v.x, x, k); v.y = mix(v.y, y, k); v.z = mix(v.z, z, k); };
/** An arm as numbers for its left side; the right is its mirror. */
type Reach = readonly [wrist: readonly [number, number, number], dir: readonly [number, number, number], broad: readonly [number, number, number], elbow: readonly [number, number, number], open: number];
const GUARD: Reach = [[28, 19.5, 31], [-0.52, 0.74, 0.42], [0.9, 0.4, -0.3], [1, 0.1, 0.4], 0.42];
const LOW: Reach = [[24, 5.4, 39], [-0.36, -0.2, 0.9], [0.35, 0.95, 0.1], [0.9, 0.25, 0.6], 0.3];
const WIDE_UP: Reach = [[34, 23, 22], [0.12, 0.96, 0.24], [0.9, -0.1, -0.4], [1, 0, 0.2], 1];
const BACK: Reach = [[41, 5, 4], [0.86, -0.12, 0.5], [0, 1, 0.12], [1, 0.3, -0.2], 0.8];
const TUCK: Reach = [[25, 4.5, 33], [-0.75, -0.25, 0.6], [0.2, 0.96, 0.1], [1, 0.3, 0.3], 0.1];
const LIMP: Reach = [[27, 1.6, 37], [0.1, -0.12, 0.98], [0.1, 0.99, 0.1], [1, 0.35, 0.4], 0.55];

function takeArm(a: ArmPose, r: Reach, side: number, k: number): void {
  const [w, d, b, e, open] = r;
  blend(a.wrist, w[0] * side, w[1], w[2], k); blend(a.dir, d[0] * side, d[1], d[2], k);
  blend(a.broad, b[0] * side, b[1], b[2], k); blend(a.elbow, e[0] * side, e[1], e[2], k);
  a.open = mix(a.open, open, k);
}

/** The claw that comes down on `p` (the stance's frame) and lies there: nearly straight from the shoulder, its broad side to the sky's side,
 *  so its back is a road up. */
function strikeArm(a: ArmPose, p: Flat, y: number, side: number, k: number): void {
  const { x: sx, z: sz } = shoulder(side < 0 ? 1 : 0), dx = p.x - sx, dz = p.z - sz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const down = 0.42, flat = Math.sqrt(1 - down * down);
  blend(a.wrist, p.x - ux * flat * 12.2, y + down * 12.2, p.z - uz * flat * 12.2, k);
  blend(a.dir, ux * flat, -down, uz * flat, k);
  blend(a.broad, uz * side, 0.05, -ux * side, k);
  blend(a.elbow, uz * side, 0.55, -ux * side, k);
  a.open = mix(a.open, 0.12, k);
}

/** The claw that swats the crown at `p` (the shell's frame): reared up over its own shoulder, then flat across its back. The arm is
 *  not long enough to stab down from above, so the claw reaches over the terraces and slaps with its whole broad side. */
function swatArm(a: ArmPose, p: Flat, side: number, body: Pose, hit: number, k: number): void {
  const sx = 15 * side, sy = -0.4, sz = 19.5, top = shellTop(p.x, p.z) + 1.4, dx = sx - p.x, dz = sz - p.z, d = Math.hypot(dx, dz) || 1;
  // Up from the spot it lands on, back toward the shoulder: as steep as leaves the elbow room over the ledges.
  let flat = 0.8;
  while (flat < 1.5 && Math.hypot(d - CLAW_M * Math.sin(flat), top + CLAW_M * Math.cos(flat) - sy) > 20.6) flat += 0.05;
  const out = CLAW_M * Math.sin(flat), ux = dx / d, uz = dz / d;
  const wx = mix(sx - ux * 3, p.x + ux * out, hit), wy = mix(sy + 21.5, top + CLAW_M * Math.cos(flat), hit), wz = mix(sz - uz * 3, p.z + uz * out, hit);
  // The body leans: what is said on the shell is carried into the stance it stands in.
  blend(a.wrist, wx + wy * body.roll, body.y + wy - wx * body.roll - wz * body.pitch, wz + wy * body.pitch, k);
  blend(a.dir, mix(ux * 0.15, -ux * Math.sin(flat), hit), mix(0.98, -Math.cos(flat), hit), mix(uz * 0.15, -uz * Math.sin(flat), hit), k);
  blend(a.broad, uz, 0, -ux, k); blend(a.elbow, ux * 0.75 + side * 0.35, 0.8, uz * 0.75, k);
}

/** How it stands `s` seconds into `f`'s act; asleep for no fight, its crown `open` where a treasure waits. `t` is the clock, for its breath. */
export function poseOf(f: Fight | null, s: number, t: number, out: Pose, open = false): Pose {
  const w = t / 1000;
  out.shudder = 0; out.mouth = 0; out.look = 0; out.crown = 0; out.quick = 6;
  if (!f) {
    out.x = out.z = out.yaw = 0;
    out.y = STAND.asleep; out.pitch = out.roll = 0; out.sunk = 1; out.eyes = 0; out.heat = 0; out.crown = open ? 1 : 0;
    for (const [i, side] of [[0, 1], [1, -1]] as const) takeArm(out.arms[i], TUCK, side, 1);
    return out;
  }
  standAt(f, s, out);
  const hurt = Math.min(3, f.crystal) / 3, breath = Math.sin(w * 1.5);
  out.y = STAND.up + breath * 0.22; out.pitch = 0.012 * Math.sin(w * 1.1); out.roll = 0.01 * Math.sin(w * 0.8 + 1);
  out.sunk = 0; out.eyes = 1; out.heat = 0.25 + 0.6 * hurt;
  // On guard: one claw high, one low, trading places with every act.
  for (const [i, side] of [[0, 1], [1, -1]] as const) {
    const a = out.arms[i];
    takeArm(a, (f.n + i) % 2 ? GUARD : LOW, side, 1);
    a.wrist.y += 0.7 * Math.sin(w * 1.3 + i * 2); a.wrist.x += 0.5 * Math.sin(w * 0.9 + i);
  }
  const B = BEAT, mine = out.arms[f.arm], side = f.arm ? -1 : 1;
  switch (f.act) {
    case 'rise': {
      const up = rise(s, B.rise.up, B.rise.stood), roar = rise(s, B.rise.roar, B.rise.roar + 0.4) * (1 - rise(s, 6.4, B.rise.len));
      out.y = STAND.up * up; out.sunk = 1 - rise(s, 1.5, 3.2);
      out.eyes = rise(s, 0.9, 1.7); out.heat = roar * 0.6 + 0.2;
      out.shudder = 0.10 * rise(s, B.rise.shake, 0.8) * (1 - up) + 0.05 * roar;
      out.pitch = 0.10 * Math.sin(up * Math.PI) - 0.17 * roar; out.roll = 0.06 * Math.sin(up * TAU);
      out.mouth = roar;
      for (const [i, q] of [[0, 1], [1, -1]] as const) { takeArm(out.arms[i], TUCK, q, 1 - up); takeArm(out.arms[i], WIDE_UP, q, roar); }
      out.quick = 9;
      break;
    }
    case 'walk': {
      const far = Math.hypot(f.to.x - f.at.x, f.to.z - f.at.z) > 1 ? 1 : 0.5, step = w * 7.4;
      out.y += 0.24 * far * Math.sin(step); out.roll += 0.022 * far * Math.sin(step / 2); out.pitch += 0.012 * far * Math.sin(step + 1);
      break;
    }
    case 'slam': {
      if (!f.aim) break;
      const p = toStance(f.aim, out), up = rise(s, 0, B.slam.up), hit = drop(s, B.slam.hit - 0.22, B.slam.hit), loose = looseAt(f);
      const off = rise(s, loose, f.len - 0.25), lean = hit * (1 - off);
      takeArm(mine, WIDE_UP, side, up);
      strikeArm(mine, p, -0.5, side, lean);
      takeArm(mine, WIDE_UP, side, off * (1 - rise(s, loose + 0.5, f.len)));
      const strain = hit * rise(s, loose - 1.1, loose) * (1 - off);
      out.pitch += -0.07 * up * (1 - hit) + 0.055 * lean; out.roll += side * (-0.09 * up * (1 - hit) + 0.05 * lean) - side * 0.03 * strain;
      out.y -= 0.7 * lean; out.shudder = 0.05 * strain; out.heat += 0.25 * up;
      out.quick = hit > 0 && off === 0 ? 26 : 8;
      break;
    }
    case 'sweep': {
      const back = rise(s, 0, B.sweep.back), turn = rise(s, B.sweep.from, B.sweep.to), off = rise(s, B.sweep.to + 0.1, f.len);
      for (const [i, q] of [[0, 1], [1, -1]] as const) {
        // They meet tip to tip in front of its face, as the blow's bearing (sweepAt) runs out between them.
        const a = out.arms[i], b = mix(1.75, 0.2, turn), k = back * (1 - off), sn = Math.sin(b), c = Math.cos(b);
        takeArm(a, BACK, q, k);
        if (s >= B.sweep.from) { blend(a.wrist, q * sn * 36, 3.4, c * 33 + 3, k); blend(a.dir, q * (sn * 0.7 - c * 0.7), -0.1, c * 0.7 + sn * 0.7, k); blend(a.broad, 0, 1, 0.1, k); }
      }
      out.y -= 1.5 * back * (1 - off); out.pitch += 0.05 * turn * (1 - off); out.heat += 0.2 * back;
      out.quick = turn > 0 && turn < 1 ? 18 : 7;
      break;
    }
    case 'stomp': {
      const up = rise(s, 0, B.stomp.up), hit = drop(s, B.stomp.hit - 0.26, B.stomp.hit), back = rise(s, B.stomp.rise, f.len);
      out.y = mix(mix(STAND.up, STAND.reared, up), STAND.sat, hit) * (1 - back) + STAND.up * back;
      out.pitch += -0.15 * up * (1 - hit);
      out.shudder = 0.04 * up * (1 - hit);
      for (const [i, q] of [[0, 1], [1, -1]] as const) { takeArm(out.arms[i], WIDE_UP, q, up * (1 - hit)); takeArm(out.arms[i], LIMP, q, hit * (1 - back)); }
      out.heat += 0.3 * up * (1 - hit);
      out.quick = hit > 0 && back === 0 ? 30 : 7;
      break;
    }
    case 'volley': {
      const tilt = rise(s, 0, 0.8) * (1 - rise(s, f.len - 0.8, f.len)), beat = (s - B.volley.first) / B.volley.every;
      const spit = beat >= 0 && beat < f.spots.length ? 1 - (beat % 1) : 0;
      out.pitch += -0.13 * tilt + 0.035 * spit; out.y -= 0.6 * tilt; out.mouth = tilt * (0.55 + 0.45 * spit);
      for (const [i, q] of [[0, 1], [1, -1]] as const) takeArm(out.arms[i], TUCK, q, tilt * 0.8);
      out.quick = 12;
      break;
    }
    case 'beam': case 'storm': {
      const k = rise(s, 0, 0.9) * (1 - rise(s, f.len - 0.7, f.len));
      out.y -= 1.6 * k; out.shudder = 0.045 * k; out.heat += 0.3 * k; out.mouth = 0.3 * k;
      for (const [i, q] of [[0, 1], [1, -1]] as const) takeArm(out.arms[i], WIDE_UP, q, k * 0.75);
      break;
    }
    case 'buck': {
      const low = rise(s, 0, B.buck.low * 0.7), go = drop(s, B.buck.throw - 0.16, B.buck.throw), rest = rise(s, B.buck.throw + 0.15, f.len - 0.4);
      out.y = mix(mix(STAND.up, STAND.up - 2.6, low), STAND.up + 2.0, go) * (1 - rest) + STAND.up * rest;
      out.roll += 0.02 * low * (1 - go) * Math.sin(s * 26) + 0.06 * side * go * (1 - rest); out.pitch += 0.05 * go * (1 - rest);
      out.shudder = 0.11 * low * (1 - go); out.heat += 0.4 * low; out.mouth = low * (1 - rest) * 0.6;
      out.quick = go > 0 && rest === 0 ? 26 : 8;
      break;
    }
    case 'swat': {
      const p = f.aim ?? { x: 0, z: 0 }, up = rise(s, 0, B.swat.up), hit = drop(s, B.swat.hit - 0.18, B.swat.hit), off = rise(s, B.swat.off, f.len), k = up * (1 - off);
      swatArm(mine, p, side, out, hit, k);
      mine.open = mix(mine.open, 0.25, k);
      out.roll -= side * 0.035 * hit * (1 - off); out.quick = hit > 0 && off === 0 ? 24 : 8;
      break;
    }
    case 'reel': {
      const k = rise(s, 0, 0.25) * (1 - rise(s, B.reel.throw + 0.5, f.len)), go = drop(s, B.reel.throw - 0.2, B.reel.throw) * (1 - rise(s, B.reel.throw + 0.2, f.len));
      out.y += -1.8 * k + 3.4 * go; out.pitch += -0.13 * k * Math.cos(s * 5) - 0.05 * go; out.roll += 0.13 * k * Math.sin(s * 6.3);
      out.shudder = 0.08 * k; out.mouth = k; out.heat = 1;
      for (const [i, q] of [[0, 1], [1, -1]] as const) takeArm(out.arms[i], WIDE_UP, q, k);
      out.quick = 11;
      break;
    }
    case 'topple': {
      const down = drop(s, 0, B.topple.down), back = rise(s, B.topple.rise, f.len), k = down * (1 - back);
      out.y = mix(STAND.up, STAND.sat, k); out.roll += side * 0.05 * k; out.eyes = 1 - 0.55 * k;
      out.shudder = 0.05 * rise(s, B.topple.rise - 1, B.topple.rise) * (1 - back); out.mouth = 0.5 * k;
      for (const [i, q] of [[0, 1], [1, -1]] as const) takeArm(out.arms[i], LIMP, q, k);
      out.quick = back > 0 ? 6 : 20;
      break;
    }
    case 'settle': {
      const down = rise(s, B.settle.down, B.settle.flat), shut = rise(s, 3.2, B.settle.flat);
      out.y = STAND.up * (1 - down); out.sunk = rise(s, 3.4, B.settle.flat + 0.6);
      out.shudder = 0.07 * rise(s, 0, 0.3) * (1 - down); out.heat = 0; out.eyes = 1 - shut; out.mouth = 0.4 * (1 - down);
      out.pitch += -0.05 * rise(s, 0, 0.8) * (1 - down);
      for (const [i, q] of [[0, 1], [1, -1]] as const) { takeArm(out.arms[i], LIMP, q, rise(s, 0.3, 1.6)); takeArm(out.arms[i], TUCK, q, down); }
      out.crown = f.crystal > 3 ? rise(s, B.settle.open, B.settle.wide) : 0; // beaten; one that everyone left keeps its treasure shut
      break;
    }
  }
  return out;
}

export const knows = (tricks: readonly Trick[], trick: Trick): boolean => tricks.includes(trick);
/** Copy a pose toward `to` by `k`, each number: how the body takes one up without a jump between two acts. */
export function lean(from: Pose, to: Pose, k: number): Pose {
  from.x = to.x; from.z = to.z; from.yaw = to.yaw; // the ground it covers is exact: every browser's giant stands on one spot
  for (const n of ['y', 'pitch', 'roll', 'sunk', 'eyes', 'heat', 'look', 'mouth', 'crown'] as const) from[n] = mix(from[n], to[n], k);
  from.shudder = to.shudder; from.quick = to.quick;
  for (const i of [0, 1] as const) {
    const a = from.arms[i], b = to.arms[i];
    for (const n of ['wrist', 'dir', 'broad', 'elbow'] as const) blend(a[n], b[n].x, b[n].y, b[n].z, k);
    a.open = mix(a.open, b.open, k);
  }
  return from;
}
export const copyPose = (from: Pose, to: Pose): Pose => lean(from, to, 1);
export { put as setV3 };
