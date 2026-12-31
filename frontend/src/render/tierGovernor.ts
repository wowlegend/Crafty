// tierGovernor.ts: what a machine that is short of time gives up, when drei's PerformanceMonitor says so every 2.5 s.
// - Fewer points come first (governorEases): a slow window makes the world be shaded at four fifths of its points, then two thirds, which TAAU
//   rebuilds and which costs no shader and no new light; quick windows give them back.
// - Then the tier steps down, for the session. A step rebuilds shaders and targets, which is seen; it keeps the lights it had (the store's `litAs`),
//   since new ones build every lit shader again. In play it never climbs: what the card holds was measured (deviceTier.ts).
// - A decision counts only while the canvas runs at its own pace (governorSamples), not where we slowed it on purpose; not in a fresh monitor's
//   first window (governorWarm), where what the step itself cost lands; and not while the game is still getting ready (settledAfter): bodies,
//   houses and their pictures arrive for twenty seconds.
import { TIERS } from './quality.js';
import type { Pace } from './canvasPace.ts';

export type Tier = keyof typeof TIERS;

const down = (t: Tier): Tier => (t === 'high' ? 'med' : 'low');

/** Of the points it would shade, how many the world does, step by step. At the lowest tier there is no other to step to, and a soft picture that moves is better than a
 *  sharp one that does not: it goes on to two fifths. */
const SHARES = [1, 0.8, 0.65], LOWEST = [...SHARES, 0.5, 0.4];
/** After a step down in points, how long until one up is tried; twice as long after each next one, to five minutes at most. */
const RAISE_MS = 30000;
/** A step up shows whether it holds before the next one is tried. */
const PROVE_MS = 10000;

interface Governor { /** How often the tier stepped down. */ declines: number; /** How far down its tier's shares. */ eased: number; raiseAt: number; raiseWait: number }
/** One for each game canvas, for the session. `share` is what the visit began at. */
export function createGovernor(share = 1, now = 0): Governor {
  const eased = LOWEST.findIndex((s) => s <= share);
  return { declines: 0, eased, raiseAt: eased && now + RAISE_MS, raiseWait: RAISE_MS };
}

/** The share the world stands at, where something else than this has set it since: a card whose answer came after the world was mounted opens at fewer points (askDevice.ts). */
export function governorStands(g: Governor, share: number, now: number) {
  if (LOWEST[g.eased] !== share) Object.assign(g, createGovernor(share, now), { declines: g.declines });
}

/** The tier under `cur`, to step to, or null at the floor. */
export function governorDecline(g: Governor, cur: Tier): Tier | null {
  if (cur === 'low') return null;
  g.declines += 1;
  return down(cur);
}

/** The share of its points the world is shaded at from this decision on, or null when points have no more to give and the tier must. */
export function governorEases(g: Governor, kind: 'decline' | 'incline', now: number, tier: Tier): number | null {
  const shares = tier === 'low' ? LOWEST : SHARES;
  if (kind === 'decline') {
    if (g.eased >= shares.length - 1) return null;
    g.eased += 1;
    g.raiseAt = now + g.raiseWait;
    g.raiseWait = Math.min(g.raiseWait * 2, 300000);
  } else if (g.eased > 0 && now >= g.raiseAt) {
    g.eased -= 1;
    g.raiseAt = now + PROVE_MS;
  }
  return shares[g.eased]!;
}

/** What is judged once everything is in: `since` play began, and `quiet` since the last thing came, ms. */
export const settledAfter = (since: number, quiet: number) => since > 40000 || (since > 8000 && quiet > 3000);

/** drei PerformanceMonitor's `iterations` (its default; GameScene passes none): the samples in one decision window. */
const MONITOR_ITERATIONS = 10;

/** Whether a monitor's decision counts: never the one of its first window. `samples` is the monitor's api.index, and it decides
 *  after each MONITOR_ITERATIONS of them. */
export function governorWarm(samples: number) {
  return samples > MONITOR_ITERATIONS;
}

/** Whether the governor may sample this canvas: only at its play pace — the setting's cap, or uncapped. */
export function governorSamples(pace: Pick<Pace, 'loop' | 'fps'>, frameCap: number) {
  if (pace.loop === 'always') return true;
  return frameCap > 0 && pace.fps === frameCap;
}

/**
 * The render distance a tier step may use. On a phone or an iPad (`pinTier`, the tier it opened on) a step in play never changes
 * it: it moves how far chunks load, the far field and the shadows, so the world would stream anew on the devices least able to.
 */
export function renderDistanceFor(tier: Tier, pinTier: Tier | null) {
  return TIERS[pinTier ?? tier].renderDistance;
}
