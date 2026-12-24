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
    expect(clockStep({ gameTime: 980, isDay: false, dawnRush: { night: 1 } })).toBe(RUSH);
    expect(clockStep({ gameTime: 1160, isDay: false, dawnRush: { night: 1 } })).toBe(40); // lands on 1200, not past it
    expect(clockStep({ gameTime: 3000 + 590, isDay: false, dawnRush: { night: 3 } })).toBe(10);
    expect(clockStep({ gameTime: 580, isDay: true, dawnRush: { night: 1 } }), 'a night called at the fire, landing on the dusk').toBe(20);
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

  it('on a page that draws slower than the frame step, the sky falls behind and pans back: it never cuts', () => {
    // CI's software renderer: frames 0.6 s apart (CI has drawn the rush at 0.55), so each is stepped by the 0.25 s cap (game/frameStep.js), and the
    // 1 Hz interval fires late and then on time, two rush ticks 0.2 s apart in one frame. The old rule snapped once the sky's lag
    // passed two ticks, a 140-unit cut in one frame; a cut is the game clock jumping, and here it never jumps.
    const state = { gameTime: HALF_CYCLE_UNITS + 380, isDay: false, dawnRush: { night: 1 } };
    const rateFor = (s) => (s.dawnRush ? RUSH : GAME_UNITS_PER_SECOND);
    const tickAt = [1.0, 2.6, 2.8, 4.4, 4.6, 6.2];
    const clock = makeSkyClock();
    let sky = followSkyClock(clock, state.gameTime, 0, rateFor(state));
    let worst = 0;
    let fired = 0;
    for (let T = 0.6; T < 9; T += 0.6) {
      while (fired < tickAt.length && tickAt[fired] <= T) {
        const next = state.gameTime + clockStep(state);
        if (Math.floor(next / HALF_CYCLE_UNITS) !== Math.floor(state.gameTime / HALF_CYCLE_UNITS)) {
          state.isDay = true;
          state.dawnRush = null;
        }
        state.gameTime = next;
        fired += 1;
      }
      const was = sky;
      sky = followSkyClock(clock, state.gameTime, Math.min(0.6, 0.25), rateFor(state));
      worst = Math.max(worst, (sky - was) / (2 * RUSH * 0.6));
    }
    expect(state.isDay, 'SETUP: the rush did not reach the dawn').toBe(true);
    expect(worst, 'one frame moved the sky further than twice the rush could pan it in that frame').toBeLessThanOrEqual(1);
    expect(sky, 'the sky did not catch the clock after the rush').toBe(state.gameTime);
  });

  it('the game clock jumping is still a cut, at the rush rate too: more than two ticks in one frame snaps', () => {
    const clock = makeSkyClock();
    followSkyClock(clock, 1000, 1 / 60, RUSH);
    expect(followSkyClock(clock, 1000 + 2 * RUSH, 1 / 60, RUSH), 'two ticks in one frame were cut to').toBeLessThan(1000 + 2 * RUSH);
    expect(followSkyClock(clock, 1000 + 4 * RUSH + 1, 1 / 60, RUSH), 'a jump of two ticks and a unit was followed').toBe(1000 + 4 * RUSH + 1);
  });

  it('however far behind, the sky pans back at no more than twice the rate', () => {
    // Frames that step no time (a clock restarted under the frame) while four rush ticks land: the sky is 240 behind.
    const clock = makeSkyClock();
    followSkyClock(clock, 1000, 1 / 60, RUSH);
    for (let k = 1; k <= 4; k++) followSkyClock(clock, 1000 + k * RUSH, 0, RUSH);
    expect(clock.t, 'SETUP: the sky moved on frames of no time').toBe(1000);
    const t = followSkyClock(clock, 1000 + 4 * RUSH, 1 / 60, RUSH);
    expect(t - 1000, 'one 1/60 s frame panned more than twice the rush').toBeLessThanOrEqual((2 * RUSH) / 60 + 1e-9);
    expect(t, 'the lag was not panned at all').toBeGreaterThan(1000);
  });
});
