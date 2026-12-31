// hideSeek.ts: hide and seek with Tansy, pure. She will not run while she is looked at: turn round, and she is off to a place of the village
// where few would see her. There she squats and cannot keep from giggling, oftener the longer it takes. Come near and look at her, and she is found.
import type { Flat } from '../types/place.ts';
import { clearBetween, wayBetween } from '../world/villageGround.ts';

/** Where she hides: behind walls, fences and piles, seen from less than half of the ground about. @internal */
export const HIDES: readonly Flat[] = [
  { x: 8.5, z: 13.5 }, { x: 15.5, z: -9.8 }, { x: -12.5, z: -4 }, { x: 16, z: -6.5 }, { x: 14, z: 12 }, { x: 15, z: -0.5 }, { x: 6, z: 6 }, { x: 13, z: 8.5 },
  { x: -16, z: 1 }, { x: -11, z: 11.5 }, { x: -7, z: -10 }, { x: -5.5, z: 3.5 },
];
export type Told = 'peeks' | 'ready' | 'giggle' | 'found' | 'gaveUp';
export interface Game {
  phase: 'count' | 'hid';
  readonly to: Flat;
  /** Seconds in this phase, of them unseen; since she last said it was peeking, and since she last giggled. */
  s: number; unseen: number; said: number; quiet: number;
  /** She goes. */
  off: boolean;
}
/** How far her giggle is heard, metres. */
export const cry = { far: 19 } as const;

const FROM_YOU_M = 9, COUNT_S = 6, WAITS_S = 22, PEEKS_S = 6, GIVES_UP_S = 110, FOUND_M = 2.7, THERE_M = 0.7;
/** Unseen this long she dares to run. */
const DARES_S = 0.5;

/** A new game, from where she and the seeker stand: somewhere out of their sight, and not where she is already. */
export function startGame(at: Flat, by: Flat, random: () => number): Game {
  const far = (h: Flat) => Math.hypot(h.x - by.x, h.z - by.z) > FROM_YOU_M && Math.hypot(h.x - at.x, h.z - at.z) > FROM_YOU_M / 2 && wayBetween(at, h).length > 0;
  const good = HIDES.filter((h) => far(h) && !clearBetween(by, h)), from = good.length ? good : HIDES;
  return { phase: 'count', to: from[Math.min(from.length - 1, Math.floor(random() * from.length))], s: 0, unseen: 0, said: 0, quiet: 0, off: false };
}

/** Where she means to be: null while she only stands and waits for a back. */
export const hidesAt = (g: Game): Flat | null => (g.phase === 'hid' || g.off ? g.to : null);

/** One frame: where she is, where the seeker is, and whether they look at her. What came of it, if anything did. */
export function stepGame(g: Game, { dt, at, by, seen }: { dt: number; at: Flat; by: Flat; seen: boolean }): Told | null {
  g.s += dt;
  if (g.phase === 'count') {
    g.unseen = seen ? 0 : g.unseen + dt;
    g.said += dt;
    // One who will not look away has her go all the same.
    g.off = g.unseen > DARES_S || g.s > WAITS_S;
    if (g.off && g.s > COUNT_S && Math.hypot(at.x - g.to.x, at.z - g.to.z) < THERE_M) { g.phase = 'hid'; g.s = g.quiet = 0; return 'ready'; }
    if (seen && g.said > PEEKS_S && !g.off) { g.said = 0; return 'peeks'; }
    return null;
  }
  if (seen && Math.hypot(at.x - by.x, at.z - by.z) < FOUND_M && clearBetween(at, by)) return 'found';
  if (g.s > GIVES_UP_S) return 'gaveUp';
  g.quiet += dt;
  if (g.quiet < (g.s < 30 ? 8 : g.s < 60 ? 5 : 3)) return null;
  g.quiet = 0;
  return 'giggle';
}
