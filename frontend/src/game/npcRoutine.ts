// The hub folk's day, pure from (home, time): most of each round a neighbour works at their post, then takes one lap round
// it and comes back; at night they stay home. The render layer reads it in a throttled tick (Game-Loop Isolation).
import type { Flat } from '../types/place.ts';

const PATROL_R = 1.7;      // the lap's radius: it passes through the post
const ROUND_S = 58;        // one round: work, then the lap
const LAP_S = 18;          // about 0.6 m/s

/** Where a neighbour of post (homeX, homeZ) means to stand at `t` seconds, into `out`. Allocates nothing. `roam` is the
 *  lap's radius: a post between walls has less room (world/hubLayout.js). */
export function routinePositionInto<P extends Flat>(out: P, homeX: number, homeZ: number, t: number, isDay: boolean, roam = PATROL_R): P {
  out.x = homeX;
  out.z = homeZ;
  if (!isDay) return out;
  // Each starts their round at their own moment, so the four never set off together.
  const own = (((homeX * 5.3 + homeZ * 9.0) % ROUND_S) + ROUND_S) % ROUND_S;
  const at = (t + own) % ROUND_S;
  if (at < ROUND_S - LAP_S) return out;
  const u = (at - (ROUND_S - LAP_S)) / LAP_S;
  const a = Math.PI * 2 * (u * u * (3 - 2 * u));
  out.x = homeX + Math.sin(a) * roam;
  out.z = homeZ + (1 - Math.cos(a)) * roam;
  return out;
}

/**
 * How far a hub NPC closes on its routine target this frame, 0..1. It used to be a fixed 0.04 PER FRAME — twice
 * as fast at 120 Hz as at 60, and still walking through every hitstop freeze (review #3, R4.6). Now a rate per
 * second, exponential so it is frame-rate independent; NPC_FOLLOW_RATE is the old 0.04 at 60 fps, so the pace is
 * unchanged there. `delta` is the WORLD delta, so a freeze holds them.
 */
export const NPC_FOLLOW_RATE = -60 * Math.log(1 - 0.04);
export function npcFollowT(delta: number) {
  return 1 - Math.exp(-NPC_FOLLOW_RATE * delta);
}

/** Turn `from` toward `to` (radians) by share `k`, the short way round. */
export function turnToward(from: number, to: number, k: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
}
