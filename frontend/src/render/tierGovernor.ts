// tierGovernor — what the quality tier does when drei's PerformanceMonitor asks for a step (plan
// docs/superpowers/plans/2026-10-27-crafty-steady-cool.md, item d; masterpiece 0f, roadmap move 1 with refute F7).
//
// PerformanceMonitor decides every 2.5 s (10 samples of 250 ms) whether the frame rate sits above or below its bounds,
// and GameScene used to step the tier on EVERY decision with no memory. A device that holds med but not high would then
// climb to high, fail, fall to med, climb again — each step a set of shader compiles and render-target reallocations,
// seen as flicker and hitches (Kevin's iPad: "very buggy / broken"). F7 is right that this oscillation is a hypothesis
// until a device run records it; nothing prevented it either. The rules, all constants:
//   1. after a decline from tier T, re-inclining to T is blocked for REINCLINE_BLOCK_MS (60 s): one transient dip costs
//      a capable machine a minute, not the session;
//   2. after SETTLE_AFTER_DECLINES (2) declines the governor settles: it never inclines again this session (it may still
//      decline — a machine that heats up later must be able to step down);
//   3. a decision is honoured only while the canvas runs at its PLAY pace (governorSamples): behind the title, a panel or
//      an unfocused window the canvas is paced down on purpose, and a frame-rate sampler reads that as a slow GPU;
//   4. a fresh monitor's FIRST window is warm-up and its decision is ignored (governorWarm; review 2026-10-27, steady-cool
//      MED 4). GameScene keys the monitor on the tier, so every step mounts a fresh one: the step's own cost (the per-tier
//      point-light pool changes NUM_POINT_LIGHTS and re-links every lit shader; shadow and composer targets reallocate)
//      lands in that window, and a capable machine could read its own step as a slow GPU and walk itself down to low. Boot
//      and every return to the play pace mount a fresh monitor too, and get the same warm-up.
//   5. fewer points come first (governorEases): where TAAU rebuilds the frame, a slow window makes the world be shaded at four fifths of its points, then
//      two thirds, which costs no shader and no new light. A step of the tier builds every lit shader again: on a rented Mac the picture stood
//      still for two seconds, eight seconds into nearly every first visit. A step now keeps the lights it had (the store's `litAs`). There the tier no longer climbs in play either: what the
//      card holds was measured before play (render/deviceTier.ts);
//   6. nothing is judged while the game is still getting ready (useSettled): bodies, houses and their pictures arrive for some twenty seconds, and a
//      device read as slow by those was sent a tier down, for three days (deviceTier.ts leftTier).
//
// WHY NO "DOUBLING PER REPEAT" (the brief's third rule). With the settle at 2 declines, at most ONE block is ever set
// before the governor settles, so a block that doubles on each repeat can never reach its second value: it would be dead
// code. Measured the other way in tests/gates/tier-governor-gates.test.js: a per-tier ban instead of a global settle let
// an oscillating monitor probe back (re-incline, then fail) once a block expired — two changes inside one minute — which
// breaks the roadmap's acceptance (at most 1 change a minute after warm-up, 0 after 60 s). If the settle count is ever
// raised, add the doubling with it, and the gate's oscillation case is what will demand it.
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
/**
 * A fresh governor: one per game canvas, for the session. It never climbs to `lostAt`, the tier this tab lost its graphics
 * at (quality.js graphicsLostAt), nor past it.
 */
export function createGovernor(lostAt: Tier | null = null): Governor {
  return { declines: 0, settled: false, blockedUntil: lostAt ? { [lostAt]: Infinity } : {}, eased: 0, raiseAt: 0, raiseWait: RAISE_MS };
}

/**
 * A decline decision. Records it in `g` and returns the tier to step to, or null when already at the floor. `cur` is the
 * tier in force, `now` ms (performance.now).
 */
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

/**
 * PURE. Whether a PerformanceMonitor decision counts: never one from the monitor's first window (rule 4 above). `samples`
 * is the monitor's api.index, the samples it has taken since it mounted; drei calls onIncline/onDecline with that api at
 * the end of each window of MONITOR_ITERATIONS samples, so the first window's decision arrives at exactly that count.
 */
export function governorWarm(samples: number) {
  return samples > MONITOR_ITERATIONS;
}

/** PURE. Whether the governor may sample this canvas: only at its play pace — the setting's cap, or uncapped. */
export function governorSamples(pace: Pick<Pace, 'loop' | 'fps'>, frameCap: number) {
  if (pace.loop === 'always') return true;
  return frameCap > 0 && pace.fps === frameCap;
}

/**
 * PURE. The render distance a tier step may use. On a coarse pointer (a phone, an iPad) a runtime step never changes it:
 * it moves the chunk-load radius (world/Terrain.jsx), the far field and the shadow extent, so a step re-streams the world
 * on exactly the devices least able to afford it. `pinTier` is the boot tier on a coarse pointer, null otherwise.
 */
export function renderDistanceFor(tier: Tier, pinTier: Tier | null) {
  const t = (pinTier && TIERS[pinTier]) || TIERS[tier] || TIERS.low;
  return t.renderDistance;
}
