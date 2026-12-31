// hotspringClock.ts: when a warm spring's vent throws, and what that does to whoever stands on it. By the clock that friends share (net/sharedClock.ts), so they see one go together. Pure.
import { VENT } from './hotspring.ts';
import { smoothstep } from '../utils/maths.ts';

/** Every so many seconds, for so many; and how long before it the ground growls. */
export const ERUPTS = Object.freeze({ every: 44, for: 6.5, growls: 4 });
/** How high it throws, metres over the vent. */
export const JET_M = 25;
/** Seconds into the round of the spring at (x, z), `now` in seconds: it throws from 0 on, and growls in the round's last few. */
export function roundOf(now: number, x: number, z: number) {
  const s = now + Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * ERUPTS.every;
  return s - Math.floor(s / ERUPTS.every) * ERUPTS.every;
}
const LIFT = 21, REACH_M = 2.3;
/** How fast it carries a body up, m/s, whose feet are at (x, y, z) in the spring's frame, `into` seconds into its round: 0 where it doesn't. */
export function throwsUp(into: number, x: number, y: number, z: number) {
  const over = y - VENT.y, d = Math.hypot(x - VENT.x, z - VENT.z);
  if (into > ERUPTS.for - 0.6 || over < -1.6 || over > JET_M || d > REACH_M + over * 0.06) return 0;
  return Math.max(0.5, Math.min(LIFT, (JET_M + 1 - over) * 1.5)) * smoothstep(0, 0.35, into);
}
