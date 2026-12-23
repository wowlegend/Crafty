// skyClock.js — the clock the SKY renders at: the game clock, followed every frame. PURE: no scene, no store.
//
// WHY IT EXISTS. The game clock is a 1 Hz setInterval (game/useDayNightClock.js: +GAME_UNITS_PER_SECOND each second;
// a per-frame store write would be a render storm). Rendered straight from it, the whole sky would STEP once a second:
// at dawn and dusk, where the key ramps from 0 to full in a few seconds (render/keyLight.js HORIZON_FADE), the light,
// the exposure and every colour would jump at each tick instead of ramping. A 1 Hz value may drive a per-frame visual only
// through a per-frame interpolation; this is that interpolation.
//
// THE RULE. Each frame the sky clock moves TOWARD the game clock at the game clock's own rate (GAME_UNITS_PER_SECOND
// per real second), faster only when it has fallen more than one tick behind (at most twice the rate), and NEVER past
// it. So between two ticks the sky keeps moving at a constant speed, it lags the game clock by about one tick (one real
// second of the cycle), and a paused clock (a menu, death, the pause) is caught up to and held, never extrapolated past.
// A cut is the GAME clock jumping: a step backwards, or one frame in which it moved further than SKY_CLOCK_SNAP
// (setTimeOfDay, a save load, sleeping through the night). The sky's own lag is never a cut: a page that draws slower
// than its frame step (frames over game/frameStep.js's 0.25 s cap, CI's software renderer) leaves the sky further
// behind, and it pans the lag back at twice the rate. Judging the lag cut a dawn rush on such a page by 140 units in one
// frame (DECISIONS, the First Night's sky).
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';

/** A move of the game clock larger than this in one frame (game units) is a jump, never followed: two ticks' worth (at
 *  the clock's own rate; a dawn rush's snap is two of its ticks). @internal the sky-clock gate reads it; followSkyClock
 *  scales it by the rate. */
export const SKY_CLOCK_SNAP = 2 * GAME_UNITS_PER_SECOND;

export interface SkyClock { t: number | null; carry: number; seen: number | null }
/**
 * A fresh sky clock. `t` is the game time the sky last rendered at; null = not yet following (snap next frame). `carry`
 * is a faster rate the sky keeps until it has caught the game clock (0 = none): the tick that ends a dawn rush lands up
 * to one rush step ahead of the sky, and the sky pans the rest at the rush's rate rather than cut to it.
 */
export function makeSkyClock(): SkyClock {
  return { t: null, carry: 0, seen: null };
}

/** Forget the followed time, so the next frame snaps to the game clock (capture renders a declared fraction instead). */
export function resetSkyClock(clock: SkyClock) {
  clock.t = null;
  clock.carry = 0;
  clock.seen = null;
  return clock;
}

/**
 * Advance `clock` one frame of `dt` real seconds toward `gameTime` and return the game time the sky renders at.
 * `rate` is the game clock's rate, units a second: GAME_UNITS_PER_SECOND, or the dawn rush's (game/dayNight.js
 * DAWN_RUSH_UNITS_PER_SECOND, which render/Atmosphere.jsx passes while `dawnRush` is set). The snap scales with it, so
 * a rush's 60-unit ticks are followed, not cut to. A non-finite or non-number `gameTime` is returned as it is
 * (render/mood.js liveCycle maps it to noon) and resets the clock.
 */
export function followSkyClock(clock: SkyClock, gameTime: number, dt: number, rate = GAME_UNITS_PER_SECOND): number {
  if (typeof gameTime !== 'number' || !Number.isFinite(gameTime)) {
    resetSkyClock(clock);
    return gameTime;
  }
  const r = Math.max(Number.isFinite(rate) && rate > 0 ? rate : GAME_UNITS_PER_SECOND, clock.carry || 0);
  // `seen` is the game time the last frame read: how far the CLOCK moved since then tells a jump from ticks.
  const moved = clock.seen === null || clock.t === null ? Infinity : gameTime - clock.seen;
  clock.seen = gameTime;
  if (clock.t === null || moved > 2 * r || moved < 0) {
    clock.t = gameTime; // the first frame, or the game clock jumped: a cut
  } else {
    const gap = gameTime - clock.t;
    const step = Number.isFinite(dt) && dt > 0 ? dt * Math.min(Math.max(r, gap), 2 * r) : 0;
    clock.t = Math.min(gameTime, clock.t + step);
  }
  // The rush rate is carried while the clock rushes, and after it only until the sky has caught the clock.
  const rushing = Number.isFinite(rate) && rate > GAME_UNITS_PER_SECOND;
  clock.carry = r > GAME_UNITS_PER_SECOND && (rushing || clock.t < gameTime) ? r : 0;
  return clock.t;
}
