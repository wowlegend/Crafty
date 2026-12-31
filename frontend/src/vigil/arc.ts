// arc.ts: how a thing flies that somebody threw (run.ts), the same on every page: from the hand to where the thrower saw it come down, in so many ms. Pure.
import type { Load } from '../game/vigil.ts';
import type { Point } from '../types/place.ts';

const PULL = 15, STEP_S = 0.04, MOST_S = 2.5;
/** What lies on the ground lies this high over it, metres. */
export const LIES_M = 0.35;

/** Where what leaves `from` at `v`, metres a second, comes down, and after how many ms. `floor` answers the ground under a point, or null where none is loaded. */
export function landing(from: Point, v: Point, floor: (x: number, z: number, y: number) => number | null): Point & { ms: number } {
  let { x, y, z } = from, up = v.y, t = 0;
  for (; t < MOST_S; t += STEP_S) {
    const nx = x + v.x * STEP_S, nz = z + v.z * STEP_S, ny = y + up * STEP_S, g = floor(nx, nz, y + 1);
    up -= PULL * STEP_S;
    // Down, or against what is too high to go over: it drops where it is.
    if (g !== null && ny <= g + LIES_M) { if (g + LIES_M - y > 1.2) { const here = floor(x, z, y + 1); if (here !== null) y = here + LIES_M; } else { x = nx; z = nz; y = g + LIES_M; } break; }
    x = nx; y = ny; z = nz;
  }
  return { x, y, z, ms: Math.max(140, Math.round(t * 1000)) };
}

/** When this page first saw each throw, by the thing and how often it was thrown. */
const began = new Map<number, { n: number; at: number }>();
export const flight = {
  /** The point `u` of the way, 0 to 1. */
  at(from: Point, to: Point, ms: number, u: number): Point {
    const secs = ms / 1000, rise = 0.125 * PULL * secs * secs * 4 * u * (1 - u);
    return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u + rise, z: from.z + (to.z - from.z) * u };
  },
  /** How far the thing is on its way at `now`, 1 once it is down. */
  share(o: Load, now: number): number {
    if (!o.from || !o.ms) return 1;
    let b = began.get(o.id);
    if (!b || b.n !== o.n) { b = { n: o.n, at: now }; began.set(o.id, b); }
    return Math.min(1, (now - b.at) / o.ms);
  },
  /** Still on its way when last drawn. */
  inAir: (o: Load, now: number): boolean => { const b = began.get(o.id); return !!b && b.n === o.n && !!o.ms && now - b.at < o.ms; },
};
