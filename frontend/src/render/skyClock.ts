// skyClock.ts: the clock the sky is drawn at. The game's own ticks once a second, and a sky drawn straight from it would step at
// each tick: at dawn the light comes up in a few seconds. So each frame the sky's clock goes toward the game's at that one's own
// rate, faster only while it is more than a tick behind, never more than twice as fast, and never past it. It lags by about a
// second, and a clock that stands is caught up to and held.
// A cut is the GAME clock jumping: back, or further in one frame than two ticks (a save, a night slept through). The sky's own
// lag is never one: a page that draws slower than its frame step leaves the sky behind, and it pans back.
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';

/** `t`: the game time the sky last stood at, null before the first frame. `carry`: a faster rate the sky keeps until it has caught
 *  up, 0 for none: the tick that ends a dawn rush lands up to one rush step ahead of the sky. `seen`: the game time last read. */
export interface SkyClock { t: number | null; carry: number; seen: number | null }
export function makeSkyClock(): SkyClock {
  return { t: null, carry: 0, seen: null };
}

/**
 * Moves `clock` on by a frame of `dt` real seconds toward `gameTime`, and answers the time the sky stands at. `rate` is the game
 * clock's, units a second: a dawn rush's is higher (game/dayNight.ts DAWN_RUSH_UNITS_PER_SECOND), and its ticks are followed, not
 * cut to. A time that is no number comes back as it is, and the clock starts over.
 */
export function followSkyClock(clock: SkyClock, gameTime: number, dt: number, rate = GAME_UNITS_PER_SECOND): number {
  if (!Number.isFinite(gameTime)) {
    Object.assign(clock, makeSkyClock());
    return gameTime;
  }
  const r = Math.max(rate, clock.carry);
  // How far the game's clock moved since the last frame tells a jump from a tick.
  const moved = clock.seen === null || clock.t === null ? Infinity : gameTime - clock.seen;
  clock.seen = gameTime;
  if (clock.t === null || moved > 2 * r || moved < 0) {
    clock.t = gameTime; // the first frame, or the game clock jumped: a cut
  } else {
    const gap = gameTime - clock.t;
    clock.t = Math.min(gameTime, clock.t + Math.max(0, dt) * Math.min(Math.max(r, gap), 2 * r));
  }
  // The rush rate is carried while the clock rushes, and after it only until the sky has caught the clock.
  clock.carry = r > GAME_UNITS_PER_SECOND && (rate > GAME_UNITS_PER_SECOND || clock.t < gameTime) ? r : 0;
  return clock.t;
}
