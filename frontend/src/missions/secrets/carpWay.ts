// carpWay.ts: the way up a waterfall for whoever leaps it with the carp (carp.ts): the water's own line, from where it meets the lake to where it breaks
// out of the rock and a leap beyond, held off the cliff. Pure.
import type { Flat, Point } from '../../types/place.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import type { Torrent } from '../../world/torrents.ts';

export interface Gate {
  key: string;
  /** Where it meets the lake, and which way that is from the cliff, 1 long. */
  foot: Point; out: Flat;
  /** The way up, a point about a metre, and how far along it each lies. */
  up: Point[]; far: number[];
  /** One leap, seconds. */
  secs: number;
  /** How fast all of it goes over the land, m/s: the one under the Isleback does (isleGate.ts), and it leads to its back. */
  goes?: Flat;
}
/** Metres off the water, out from the cliff and up; how far over the top it goes; how fast on the whole; the least and the most a leap takes, seconds. */
const OFF = 1.6, OVER = 0.9, CREST = 9, MPS = 19, LEAST = 3.4, MOST = 7;
const TAKES_M = 6.5, NEAR_FACE = 7, FASTEST = 55, HOLDS = 3.5;

export function gateOf(key: string, { strands }: Pick<Torrent, 'strands'>): Gate | null {
  const way = strands[0]!, met = way.findIndex((p) => p.y < SEA_LEVEL + 1.2);
  if (met < 6) return null;
  const down = way.slice(0, met + 1), lean = (i: number): Flat => { const a = down[Math.max(0, i - 4)]!, b = down[Math.min(met, i + 4)]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
  const off = down.map((p, i) => { const o = lean(i); return { x: p.x + o.x * OFF, y: p.y + OVER, z: p.z + o.z * OFF }; }), top = off[0]!, back = lean(2);
  const mean = (i: number, k: 'x' | 'y' | 'z') => { let sum = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(met, i + 2); j++) { sum += off[j]![k]; n++; } return sum / n; };
  const up = off.map((_, i) => ({ x: mean(i, 'x'), y: mean(i, 'y'), z: mean(i, 'z') })).reverse();
  for (let i = 1; i <= CREST; i++) { const out = (i / CREST) ** 2 * CREST * 0.9; up.push({ x: top.x + back.x * out, y: top.y + i * 1.3, z: top.z + back.z * out }); } // out over the lake, the land before them
  const far = [0];
  for (let i = 1; i < up.length; i++) { const a = up[i - 1]!, b = up[i]!; far.push(far[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); }
  const foot = way[met]!;
  return { key, foot: { x: foot.x, y: SEA_LEVEL, z: foot.z }, out: lean(met), up, far, secs: Math.min(MOST, Math.max(LEAST, far.at(-1)! / MPS)) };
}

/** Whether somebody at `p` is in the water with them. */
export const enters = (g: Gate, p: Readonly<Point>) => Math.hypot(p.x - g.foot.x, p.z - g.foot.z) < TAKES_M && Math.abs(p.y - g.foot.y) < NEAR_FACE;

/** Where a leap is `t` seconds in: gathering itself at first, and fastest as it breaks out at the top. */
export function leapAt(g: Gate, t: number, out: Point = { x: 0, y: 0, z: 0 }): Point {
  const k = Math.min(1, Math.max(0, t / g.secs)), m = (0.3 * k + 0.7 * k * k) * g.far.at(-1)!;
  let lo = 0, hi = g.far.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (g.far[mid]! <= m) lo = mid; else hi = mid; }
  const a = g.up[lo]!, b = g.up[hi]!, u = Math.min(1, Math.max(0, (m - g.far[lo]!) / (g.far[hi]! - g.far[lo]! || 1)));
  out.x = a.x + (b.x - a.x) * u; out.y = a.y + (b.y - a.y) * u; out.z = a.z + (b.z - a.z) * u;
  return out;
}
const _a: Point = { x: 0, y: 0, z: 0 }, _b: Point = { x: 0, y: 0, z: 0 };
/** How it carries whoever is at `p`, m/s. */
export function borneUp(g: Gate, t: number, p: Readonly<Point>, out: Point): Point {
  const a = leapAt(g, t, _a), b = leapAt(g, t + 0.1, _b);
  out.x = (b.x - a.x) * 10 + (a.x - p.x) * HOLDS + (g.goes?.x ?? 0); out.y = (b.y - a.y) * 10 + (a.y - p.y) * HOLDS; out.z = (b.z - a.z) * 10 + (a.z - p.z) * HOLDS + (g.goes?.z ?? 0);
  const v = Math.hypot(out.x, out.y, out.z);
  if (v > FASTEST) { const k = FASTEST / v; out.x *= k; out.y *= k; out.z *= k; }
  return out;
}
/** How far whoever is carried has been left behind, metres. */
export const behind = (g: Gate, t: number, p: Readonly<Point>) => { const a = leapAt(g, t, _a); return Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z); };
