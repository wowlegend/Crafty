import { describe, it, expect } from 'vitest';
import { makeSkyClock, followSkyClock } from './skyClock.js';
import { clockStep, DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.js';

const UPS = GAME_UNITS_PER_SECOND, RUSH = DAWN_RUSH_UNITS_PER_SECOND;

describe('the sky between two ticks of the game clock', () => {
  it('moves at the clock\'s own rate, never past it, and faster only when more than a tick behind', () => {
    const c = makeSkyClock();
    expect(followSkyClock(c, 100, 1 / 60)).toBe(100);
    expect(followSkyClock(c, 100 + UPS, 0.25)).toBeCloseTo(100 + UPS / 4, 9);
    expect(followSkyClock(c, 100 + UPS, 0.75)).toBe(100 + UPS);
    expect(followSkyClock(c, 100 + UPS, 5), 'a clock that stands is held').toBe(100 + UPS);
    const d = makeSkyClock();
    followSkyClock(d, 100, 0);
    expect(followSkyClock(d, 100 + 1.5 * UPS, 0.1) - 100).toBeGreaterThanOrEqual(0.14 * UPS);
  });

  it('is cut to where the clock jumps, back or on, and starts over after a broken time', () => {
    const c = makeSkyClock();
    followSkyClock(c, 500, 0);
    expect(followSkyClock(c, 300, 1 / 60)).toBe(300);
    expect(followSkyClock(c, 300 + 2 * UPS + 1, 1 / 60)).toBe(300 + 2 * UPS + 1);
    expect(followSkyClock(c, NaN, 1 / 60)).toBeNaN();
    expect(followSkyClock(c, 104, 1 / 60)).toBe(104);
  });
});

// The night from its third wave to past dawn, with the captain down: the clock ticks once a second, and the rush ends at the dawn.
function rush(frame, step = frame) {
  const state = { gameTime: HALF_CYCLE_UNITS + 380, isDay: false, dawnRush: { night: 1 } }, clock = makeSkyClock();
  let sky = followSkyClock(clock, state.gameTime, 0, RUSH), worst = 0, next = 1;
  for (let T = frame; T < 11; T += frame) {
    for (; next <= T; next++) {
      state.gameTime += clockStep(state);
      if (state.gameTime >= 2 * HALF_CYCLE_UNITS) { state.isDay = true; state.dawnRush = null; }
    }
    const was = sky;
    sky = followSkyClock(clock, state.gameTime, step, state.dawnRush ? RUSH : UPS);
    worst = Math.max(worst, (sky - was) / (2 * RUSH * frame));
  }
  return { worst, sky, state, clock };
}

it('a dawn rush is panned and never cut to, on a page that draws well and on one that draws two frames a second', () => {
  for (const [frame, step] of [[1 / 60], [0.6, 0.25]]) {
    const { worst, sky, state, clock } = rush(frame, step);
    expect(state.isDay, 'SETUP: the rush did not reach the dawn').toBe(true);
    expect(worst, `frames of ${frame} s: one moved the sky faster than twice the rush`).toBeLessThanOrEqual(1);
    expect(state.gameTime - sky, 'the sky did not catch the clock').toBeLessThanOrEqual(2 * UPS);
    expect(clock.carry, 'the rush went on after it').toBe(0);
  }
});
