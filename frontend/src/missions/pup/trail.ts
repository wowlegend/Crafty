// trail.js — where the Lost Pup's story runs in a world: its mother's den, and the way the pup wandered from it, laid over
// the land as it lies (nothing here shapes the ground). Pure, and a function of the world's own noise, as sites.js is.
//
// `ground(x, z)` answers { y, wet, cold } for a column. The trail is WAYS points STEP_M apart, the den first and the pup's
// hiding place last, and every step between two of them is a walk.

export interface Spot { readonly x: number; readonly z: number }
/** The world's own noise: a smooth number from -1 to 1 for a place. */
export type Noise2D = (x: number, y: number) => number;
/** What the trail asks of a column. */
export type Ground = (x: number, z: number) => { y: number; wet: boolean; cold: boolean };
/** A trail as it was found, the way a mission's site is told: (x, z) the den, no turn of its own and no floor. */
export interface Trail extends Spot {
  readonly id: string;
  readonly turn: number;
  readonly floor: number;
  readonly points: readonly Spot[];
  readonly cold: number;
  readonly cost: number;
}

/** The standing stones of a windy leg, each a dash from the last. */
export const stonesOf = (a: Spot, b: Spot) => [0.3, 0.68].map((k, i) => ({ x: a.x + (b.x - a.x) * k + (i ? 1.2 : -1.2), z: a.z + (b.z - a.z) * k + (i ? -1 : 1) }));

const RINGS = [330, 370, 410, 450];
const BEARINGS = 24;
export const STEP_M = 27;
export const WAYS = 8;
/** The pup's way wanders at most this far off its last line at each point, radians. */
const TURN = 0.95;
/** A walk's steepest metre; the player's own feet manage half as much again. */
const STEEP = 0.8;
/** Metres the whole of it keeps from the other missions' middles. */
const APART_M = 150;

/** What walking from a to b meets: its steepest metre, how much of it is cold, and whether any of it is wet. */
function leg(a: Spot, b: Spot, ground: Ground) {
  let last = ground(a.x, a.z), steep = 0, cold = 0, wet = false;
  const n = STEP_M / 3;
  for (let i = 1; i <= n; i++) {
    const g = ground(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n);
    steep = Math.max(steep, Math.abs(g.y - last.y) / 3);
    wet ||= g.wet;
    cold += g.cold ? 1 / n : 0;
    last = g;
  }
  return { steep, cold, wet };
}

/** Whether a disc of ground is level enough to lie down on: the den's and the hiding place's. */
function level(p: Spot, ground: Ground, r = 5) {
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 8; k++) {
    const g = ground(p.x + Math.cos(k * 0.785) * r, p.z + Math.sin(k * 0.785) * r);
    if (g.wet) return Infinity;
    lo = Math.min(lo, g.y); hi = Math.max(hi, g.y);
  }
  return hi - lo;
}

function walkFrom(den: Spot, bearing: number, noise2D: Noise2D, ground: Ground, others: readonly Spot[]) {
  const points = [den];
  let way = bearing, cost = level(den, ground) * 2, cold = 0;
  for (let i = 1; i < WAYS; i++) {
    const from = points[i - 1];
    let best: { c: number; to: Spot; a: number; cold: number } | null = null;
    for (let k = -3; k <= 3; k++) {
      const a = way + (k / 3) * TURN;
      const to = { x: Math.round(from.x + Math.cos(a) * STEP_M), z: Math.round(from.z + Math.sin(a) * STEP_M) };
      const l = leg(from, to, ground);
      // It never lies along its own line: the pup zigzagged, and a straight trail needs no following.
      const straight = Math.abs(k) === 0 ? 0.6 : 0;
      const wander = noise2D(to.x * 0.13 + i, to.z * 0.13) * 0.8;
      const crowded = others.some((o) => Math.hypot(o.x - to.x, o.z - to.z) < APART_M);
      const c = (l.wet ? 300 : 0) + (l.steep > STEEP ? 60 + l.steep * 20 : l.steep * 4) + straight + wander - l.cold * 1.5 + (crowded ? 200 : 0);
      if (!best || c < best.c) best = { c, to, a, cold: l.cold };
    }
    points.push(best!.to);
    way = best!.a;
    cost += best!.c;
    cold += best!.cold / (WAYS - 1);
  }
  cost += level(points[WAYS - 1], ground) * 2;
  return { points, cost, cold };
}

/** The world's trail: { x, z, points, cold, cost }, (x, z) the den. `others` are the places it keeps clear of. */
export function findTrail(noise2D: Noise2D, ground: Ground, others: readonly Spot[]): Trail | null {
  const search = trailSteps(noise2D, ground, others);
  for (;;) { const step = search.next(); if (step.done) return step.value; }
}

/** findTrail a den at a time, for a caller with frames to draw between them: the whole of it is a tenth of a second. */
export function* trailSteps(noise2D: Noise2D, ground: Ground, others: readonly Spot[]): Generator<void, Trail | null> {
  const first = Math.floor((noise2D(1333.1, 77.9) * 0.5 + 0.5) * BEARINGS);
  let best: Pick<Trail, 'x' | 'z' | 'points' | 'cold' | 'cost'> | null = null;
  for (let ring = 0; ring < RINGS.length; ring++) {
    for (let k = 0; k < BEARINGS; k++) {
      const a = ((first + k) % BEARINGS) * ((2 * Math.PI) / BEARINGS);
      const den = { x: Math.round(Math.cos(a) * RINGS[ring]), z: Math.round(Math.sin(a) * RINGS[ring]) };
      if (ground(den.x, den.z).wet || others.some((o) => Math.hypot(o.x - den.x, o.z - den.z) < APART_M)) continue;
      // Along the ring either way, so it neither runs home nor out into the wilds.
      for (const side of [1, -1]) {
        const w = walkFrom(den, a + (side * Math.PI) / 2, noise2D, ground, others);
        const cost = w.cost - w.cold * 14 + ring * 2;
        if (!best || cost < best.cost) best = { x: den.x, z: den.z, points: w.points, cold: w.cold, cost };
      }
      yield;
    }
  }
  return best && Object.freeze({ id: 'pup', turn: 0, floor: 0, ...best, points: Object.freeze(best.points.map(Object.freeze) as Spot[]) });
}
