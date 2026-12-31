// rules.ts: where three stones may come up, and which of them is meant. Pure: what it asks of the world is handed in.
import { HOME_RING, HUB_BUILDINGS, HUB_FIRE, standsAt } from '../../world/hubLayout.ts';
import type { Flat, Point } from '../../types/place.ts';

/** How far ahead they stand for one who stands, how far apart round the player there, and how much room each wants round it and over it. */
export const AHEAD_M = 4.6, APART = 0.5, ROOM_M = 0.75, HIGH_M = 3;
/** The turns tried from straight ahead when the ground there will not have them, radians. */
const TURNS = [0, 0.3, -0.3, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, Math.PI];
/** How many of those are before the player's eyes. */
const IN_VIEW = 5;
/** The most the ground may rise or fall between the player's feet and a stone's. */
const STEP_M = 2.6;
/** Whoever runs has them this many seconds further on, or would be past them before they stood; but never further than this. */
const LEAD_S = 1.7, FURTHEST_M = 14;
export const aheadOf = (mps: number) => Math.min(FURTHEST_M, AHEAD_M + Math.max(0, mps) * LEAD_S);
/** What they keep clear of: the fire's own place, the great ring, a building and the way round it. */
const FIRE_M = 5, RING_M = 5, BUILDING_M = 5;

export interface Ground {
  /** The height of the ground there, near `y`, or null where there is none, or water stands on it. */
  floor(x: number, z: number, y: number): number | null;
  /** Whether nothing is in the way between two places. */
  clear(from: Point, to: Point): boolean;
  /** Somebody stands there, or something that is pressed. */
  taken(x: number, z: number): boolean;
}

/** The village's own places, where nothing comes up. */
export const homely = ({ x, z }: Flat) => Math.hypot(x - HUB_FIRE.x, z - HUB_FIRE.z) < FIRE_M || Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < RING_M
  || HUB_BUILDINGS.some((b) => { const m = standsAt(b); return Math.hypot(x - m.x, z - m.z) < BUILDING_M; });

/** Three places in an arc before the soles at `at` of whoever looks along `look`, the left one first; or null where there is no room for them.
 *  `anywhere`: behind them too, once they have waited; `ahead`: how far off. */
export function placesFor(at: Point, look: Flat, g: Ground, anywhere = true, ahead = AHEAD_M): Point[] | null {
  const facing = Math.atan2(look.z, look.x), k = AHEAD_M / ahead; // as far apart in the end, however far off
  next: for (const turn of anywhere ? TURNS : TURNS.slice(0, IN_VIEW)) {
    const out: Point[] = [];
    for (const side of [-APART, 0, APART]) {
      const a = facing + turn * k + side * k, x = at.x + Math.cos(a) * ahead, z = at.z + Math.sin(a) * ahead, y = g.floor(x, z, at.y + 0.6);
      if (y === null || Math.abs(y - at.y) > STEP_M / k || homely({ x, z }) || g.taken(x, z)) continue next;
      // A stone stands on its whole foot, not over an edge.
      for (const [dx, dz] of [[ROOM_M, 0], [-ROOM_M, 0], [0, ROOM_M], [0, -ROOM_M]]) { const e = g.floor(x + dx, z + dz, y + 0.6); if (e === null || Math.abs(e - y) > 0.8) continue next; }
      const eye = { x: at.x, y: at.y + 1, z: at.z }, mid = { x, y: y + 1, z };
      if (!g.clear(eye, mid) || !g.clear({ x, y: y + 0.3, z }, { x, y: y + HIGH_M, z })) continue next;
      out.push({ x, y, z });
    }
    return out;
  }
  return null;
}

/** Where `n` stones stand of three places in a row: one in the middle, two on either side of it. */
export const standAt = <P,>(three: readonly P[], n: number): readonly P[] => (n === 1 ? [three[1]] : n === 2 ? [three[0], three[2]] : three);

/** How near a stone is taken from, and how wide of the look it may stand. */
export const TAKE_M = 7.5;
const WIDE = 0.34, BESIDE_M = 1.9;
/** The stone that is meant: the one nearest the middle of the view, or one the player stands right beside. -1 for none. */
export function meant(stones: readonly Point[], soles: Point, eye: Point, look: Point): number {
  let best = -1, least = WIDE;
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i], d = Math.hypot(s.x - soles.x, s.z - soles.z);
    if (d > TAKE_M) continue;
    const x = s.x - eye.x, y = s.y + 1 - eye.y, z = s.z - eye.z, far = Math.hypot(x, y, z) || 1;
    // The height of the look matters little: a child looks at the foot of a stone and means it.
    const off = Math.abs(Math.atan2(x * look.z - z * look.x, x * look.x + z * look.z)) + 0.25 * Math.abs(Math.asin(Math.max(-1, Math.min(1, look.y))) - Math.asin(y / far)) - (d < BESIDE_M ? 0.2 : 0);
    if (off < least) { least = off; best = i; }
  }
  return best;
}
