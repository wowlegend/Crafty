// tierGovernor.ts: what the quality tier does when drei's PerformanceMonitor asks for a step. The monitor decides every 2.5 s
// whether the frame rate is above or below its bounds, and has no memory: a device that holds med but not high would climb and
// fall for ever, and every step rebuilds shaders and render targets, which is seen as flicker and hitches. So:
//   1. after a decline from a tier, climbing back to it is blocked for REINCLINE_BLOCK_MS: a passing dip costs a minute;
//   2. after SETTLE_AFTER_DECLINES declines it never climbs again this session, and may still fall: a machine heats up. (One block
//      at most is set before that, so there is nothing for a longer second one to do);
//   3. a decision counts only while the canvas runs at its own pace (governorSamples), not where we slowed it on purpose;
//   4. a fresh monitor's first window does not count (governorWarm): GameScene mounts one at every step and every return to
//      play, and what the step itself cost lands in that window;
//   5. fewer points come first (governorEases): where TAAU rebuilds the frame, a slow window makes the world be shaded at four
//      fifths of its points, then two thirds, which costs no shader and no new light. A step keeps the lights it had (the
//      store's `litAs`): new ones build every lit shader again, and the picture stood still for two seconds. There the tier does
//      not climb in play either: what the card holds was measured before (render/deviceTier.ts);
//   6. nothing is judged while the game is still getting ready (useSettled): bodies, houses and their pictures arrive for some
//      twenty seconds, and a device judged by those was sent a tier down for three days (deviceTier.ts leftTier).
import { TIERS } from './quality.js';
import type { Pace } from './canvasPace.ts';

export type Tier = keyof typeof TIERS;

export const REINCLINE_BLOCK_MS = 60000;
export const SETTLE_AFTER_DECLINES = 2;

const up = (t: Tier): Tier => (t === 'low' ? 'med' : 'high');
const down = (t: Tier): Tier => (t === 'high' ? 'med' : 'low');

/** Of the points it would shade, how many the world does, step by step. */
const SHARES = [1, 0.8, 0.65];
/** After a step down in points, how long until one up is tried; twice as long after each next one, to five minutes at most. */
const RAISE_MS = 30000;

export interface Governor { declines: number; settled: boolean; blockedUntil: Partial<Record<Tier, number>>; /** How far down SHARES. */ eased: number; raiseAt: number; raiseWait: number }
/** One for each game canvas, for the session. It never climbs to `lostAt`, the tier this tab lost its graphics at (quality.ts
 *  graphicsLostAt), nor past it. */
export function createGovernor(lostAt: Tier | null = null): Governor {
  return { declines: 0, settled: false, blockedUntil: lostAt ? { [lostAt]: Infinity } : {}, eased: 0, raiseAt: 0, raiseWait: RAISE_MS };
}

/** A decline at `now` ms: the tier to step to, or null at the floor. */
export function governorDecline(g: Governor, cur: Tier, now: number): Tier | null {
  const next = down(cur);
  if (next === cur) return null;
  g.declines += 1;
  g.blockedUntil[cur] = Math.max(g.blockedUntil[cur] ?? 0, now + REINCLINE_BLOCK_MS);
  if (g.declines >= SETTLE_AFTER_DECLINES) g.settled = true;
  return next;
}

/** An incline decision. Returns the tier to step to, or null when settled, at the `ceiling` (the tier this device's card was
 *  measured to hold with room to spare: a steady frame rate cannot tell a card at half its power from one flat out), or the
 *  target is blocked. */
export function governorIncline(g: Governor, cur: Tier, now: number, ceiling: Tier = 'high'): Tier | null {
  if (g.settled || cur === ceiling) return null;
  const next = up(cur);
  if (next === cur || (cur === 'med' && ceiling === 'low')) return null;
  if (now < (g.blockedUntil[next] || 0)) return null;
  return next;
}

/** Rule 5: the share of its points the world is shaded at from this decision on, or null when points have no more to give and the tier must. */
export function governorEases(g: Governor, kind: 'decline' | 'incline', now: number): number | null {
  if (kind === 'decline') {
    if (g.eased === SHARES.length - 1) return null;
    g.eased += 1;
    g.raiseAt = now + g.raiseWait;
    g.raiseWait = Math.min(g.raiseWait * 2, 300000);
  } else if (g.eased > 0 && now >= g.raiseAt) g.eased -= 1;
  return SHARES[g.eased]!;
}

/** What is judged once everything is in: `since` play began, and `quiet` since the last thing came, ms. */
export const settledAfter = (since: number, quiet: number) => since > 40000 || (since > 8000 && quiet > 3000);

/** drei PerformanceMonitor's `iterations` (its default; GameScene passes none): the samples in one decision window. */
export const MONITOR_ITERATIONS = 10;

/** Whether a monitor's decision counts: never the one of its first window. `samples` is the monitor's api.index, and it decides
 *  after each MONITOR_ITERATIONS of them. */
export function governorWarm(samples: number) {
  return samples > MONITOR_ITERATIONS;
}

/** PURE. Whether the governor may sample this canvas: only at its play pace — the setting's cap, or uncapped. */
export function governorSamples(pace: Pick<Pace, 'loop' | 'fps'>, frameCap: number) {
  if (pace.loop === 'always') return true;
  return frameCap > 0 && pace.fps === frameCap;
}

/**
 * The render distance a tier step may use. On a phone or an iPad (`pinTier`, the tier it opened on) a step in play never changes
 * it: it moves how far chunks load, the far field and the shadows, so the world would stream anew on the devices least able to.
 */
export function renderDistanceFor(tier: Tier, pinTier: Tier | null) {
  const t = (pinTier && TIERS[pinTier]) || TIERS[tier] || TIERS.low;
  return t.renderDistance;
}
