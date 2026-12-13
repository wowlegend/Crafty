import { describe, it, expect } from 'vitest';
import { makeSkyClock, followSkyClock } from './skyClock.js';
import { clockStep, DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.js';

// THE DAWN RUSH'S SKY (W3-A N6a): after the captain falls the clock steps 60 units a tick, and the sky pans through it.
// A cut is a frame in which the sky moved further than the rush could pan it in that frame's time.
const RUSH = DAWN_RUSH_UNITS_PER_SECOND;

/** The night from wave 3 (380 units in) to past dawn at 60 frames a second, the clock ticking once a second as the
 *  game's does (clockStep), the rush ending at the crossing. `rateFor(state)` is what Atmosphere passes. */
function rush(rateFor, { fps = 60, tailSeconds = 3 } = {}) {
  const state = { gameTime: HALF_CYCLE_UNITS + 380, isDay: false, dawnRush: { night: 1 } };
  const clock = makeSkyClock();
  const dt = 1 / fps;
  let sky = followSkyClock(clock, state.gameTime, dt, rateFor(state));
  let cuts = 0;
  let ticks = 0;
  for (let second = 0; second < 8 + tailSeconds; second++) {
    const next = state.gameTime + clockStep(state);
    if (Math.floor(next / HALF_CYCLE_UNITS) !== Math.floor(state.gameTime / HALF_CYCLE_UNITS)) {
      state.isDay = true;
      state.dawnRush = null; // setGameTime ends the rush on the crossing
    }
    state.gameTime = next;
    ticks += 1;
    for (let f = 0; f < fps; f++) {
      const was = sky;
      sky = followSkyClock(clock, state.gameTime, dt, rateFor(state));
      if (sky - was > 2 * RUSH * dt + 1e-9) cuts += 1;
    }
  }
  return { cuts, ticks, sky, state };
}

describe('the dawn rush: the clock runs out the night at 60 units a tick, and the sky pans it', () => {
  it('clockStep: the base rate by day and at night with no rush; 60 a tick in a rush, landing exactly on the dawn', () => {
    expect(clockStep({ gameTime: 100, isDay: true, dawnRush: null })).toBe(GAME_UNITS_PER_SECOND);
    expect(clockStep({ gameTime: 900, isDay: false, dawnRush: null })).toBe(GAME_UNITS_PER_SECOND);
    expect(clockStep({ gameTime: 900, isDay: true, dawnRush: { night: 1 } })).toBe(GAME_UNITS_PER_SECOND);
    expect(clockStep({ gameTime: 980, isDay: false, dawnRush: { night: 1 } })).toBe(RUSH);
    expect(clockStep({ gameTime: 1160, isDay: false, dawnRush: { night: 1 } })).toBe(40); // lands on 1200, not past it
    expect(clockStep({ gameTime: 3000 + 590, isDay: false, dawnRush: { night: 3 } })).toBe(10);
  });

  it('from wave 3, day comes in 4 ticks (within the 6 s the beat allows), and the sky never cuts', () => {
    const run = rush((s) => (s.dawnRush ? RUSH : GAME_UNITS_PER_SECOND));
    expect(run.state.isDay).toBe(true);
    const ticksToDawn = Math.ceil((HALF_CYCLE_UNITS - 380) / RUSH);
    expect(ticksToDawn).toBe(4);
    expect(run.cuts, 'the sky cut during or after the rush').toBe(0);
    expect(run.sky).toBe(run.state.gameTime); // caught up by the end
  });

  it('control: the sky followed at the base rate cuts at every rush tick (4 cuts), so the rate is what pans it', () => {
    expect(rush(() => GAME_UNITS_PER_SECOND).cuts).toBe(4);
  });

  it('the tick that ends the rush is still panned: the sky keeps the rush rate until it has caught the clock', () => {
    const clock = makeSkyClock();
    followSkyClock(clock, 1160, 1 / 60, RUSH);
    // The crossing: the clock is at 1200 and the rush has ended, so Atmosphere passes the base rate again.
    const first = followSkyClock(clock, 1200, 1 / 60, GAME_UNITS_PER_SECOND);
    expect(first, 'the end of the rush cut to dawn').toBeLessThan(1200);
    for (let f = 0; f < 60; f++) followSkyClock(clock, 1200, 1 / 60, GAME_UNITS_PER_SECOND);
    expect(clock.t).toBe(1200);
    expect(clock.carry, 'the rush rate outlived the catch-up').toBe(0);
    // Back on the base rate: an ordinary jump (setTimeOfDay, 100 units) is a cut again, not a rush-rate pan.
    expect(followSkyClock(clock, 1300, 1 / 60, GAME_UNITS_PER_SECOND)).toBe(1300);
  });
});
