// ways.ts: a way on foot from one column to another, for a body that a program plays (src/open/body.ts).
import { STEP_UP } from '../game/localPath.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import type { Flat, Point } from '../types/place.ts';
import type { Land } from './land.ts';

/** How far one search looks, metres each way, and how many columns it may try. */
const LOOKS_M = 28, TRIES = 1500;
/** Deeper than this they would swim, and a drop higher than that they would not take. */
const WADES = 0.7, DROPS = 5;
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]] as const;

/** Where feet at height `from` come to stand on column (x, z), or null when they do not get there in a step. */
export function stepTo(land: Land, x: number, z: number, from: number): number | null {
  const at = (feet: number) => {
    const y = land.floor(x + 0.5, z + 0.5, feet, 1.8, DROPS + STEP_UP);
    return y === null || !Number.isFinite(y) || y - from > STEP_UP || from - y > DROPS || y < SEA_LEVEL - WADES ? null : y;
  };
  return at(from + STEP_UP) ?? at(from); // from where a step up would bring them; and under a lintel too low for that, as they stand
}

/** The columns to walk, first step first: to within `near` of the goal, or as near to it as the search came; empty when no step helps. `bars`: a step that is not to be taken, as past
 *  somebody who wants room. */
export function wayTo(land: Land, at: Point, goal: Flat, near = 0.8, bars: (from: Flat, to: Flat) => boolean = () => false): Point[] {
  const sx = Math.floor(at.x), sz = Math.floor(at.z), gx = Math.floor(goal.x), gz = Math.floor(goal.z);
  const left = (x: number, z: number) => { const a = Math.abs(x - gx), b = Math.abs(z - gz); return Math.max(a, b) + 0.42 * Math.min(a, b); };
  interface Node { x: number; z: number; y: number; g: number; f: number; from: Node | null; done: boolean }
  const first: Node = { x: sx, z: sz, y: at.y, g: 0, f: left(sx, sz), from: null, done: false };
  const seen = new Map([[`${sx}_${sz}`, first]]), open = [first];
  let best = first;
  for (let tries = 0; open.length && tries < TRIES; tries++) {
    const n = pop(open);
    if (n.done) continue;
    n.done = true;
    if (left(n.x, n.z) < left(best.x, best.z)) best = n;
    if (left(n.x, n.z) <= near) break;
    for (const [dx, dz, cost] of STEPS) {
      const x = n.x + dx, z = n.z + dz;
      if (Math.abs(x - sx) > LOOKS_M || Math.abs(z - sz) > LOOKS_M) continue;
      if (bars({ x: n.x + 0.5, z: n.z + 0.5 }, { x: x + 0.5, z: z + 0.5 })) continue;
      const y = stepTo(land, x, z, n.y);
      if (y === null || (dx && dz && (stepTo(land, n.x + dx, n.z, n.y) === null || stepTo(land, n.x, n.z + dz, n.y) === null))) continue;
      const g = n.g + cost + Math.abs(y - n.y) * 0.4, key = `${x}_${z}`, was = seen.get(key);
      if (was && was.g <= g) continue;
      const next: Node = { x, z, y, g, f: g + left(x, z), from: n, done: false };
      seen.set(key, next);
      push(open, next);
    }
  }
  const way: Point[] = [];
  for (let n: Node | null = best; n?.from; n = n.from) way.push({ x: n.x + 0.5, y: n.y, z: n.z + 0.5 });
  return way.reverse();
}

/* A heap, least `f` first. */
function push<T extends { f: number }>(heap: T[], n: T) {
  let i = heap.push(n) - 1;
  for (let up = (i - 1) >> 1; i > 0 && heap[up].f > n.f; up = (i - 1) >> 1) { heap[i] = heap[up]; i = up; }
  heap[i] = n;
}
function pop<T extends { f: number }>(heap: T[]): T {
  const top = heap[0], last = heap.pop()!;
  if (!heap.length) return top;
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= heap.length) break;
    if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c += 1;
    if (heap[c].f >= last.f) break;
    heap[i] = heap[c];
    i = c;
  }
  heap[i] = last;
  return top;
}
