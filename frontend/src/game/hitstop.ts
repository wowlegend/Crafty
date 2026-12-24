// hitstop.ts: the world stands still for a moment when a blow lands. Quick hits add to the freeze in force, but only to HITSTOP_BURST_CAP_MS, or five
// of them would read as lag and not as weight. One long beat, such as the dragon's entrance, is held whole.

import { HITSTOP } from './trauma.ts';

/** How long one hit of the player's holds the world, by the damage it dealt. `juice` is the setting. */
export function hitstopForHit(damage: number, juice = 1) {
  const weight = damage >= 40 ? 'crit' : damage >= 30 ? 'heavy' : 'light';
  return HITSTOP[weight] * juice;
}

/** The most that hits together may hold it, ms. */
const HITSTOP_BURST_CAP_MS = 180;

/** 0 while the world stands still. Both are performance.now's. */
export function worldTimeScale(now: number, hitstopUntil: number): 0 | 1 {
  return now < hitstopUntil ? 0 : 1;
}

/** One more hit of `ms` on top of the freeze in force, `cur`. It never shortens it. */
export function stackHitstop(cur: { until: number; start: number }, now: number, ms: number): { until: number; start: number } {
  if (!(ms > 0)) return cur;
  if (now >= cur.until) return { until: now + ms, start: now };
  return { until: Math.max(cur.until, Math.min(now + ms, cur.start + Math.max(HITSTOP_BURST_CAP_MS, ms))), start: cur.start };
}
