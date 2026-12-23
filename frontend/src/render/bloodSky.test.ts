import { describe, it, expect } from 'vitest';
import { bloodAt, bloodRamp } from './bloodSky.ts';
import { FIRST_BLOOD_NIGHT } from '../game/bloodMoon.ts';
import { followSkyClock, makeSkyClock } from './skyClock.js';
import { CYCLE_UNITS, DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND, crossedIntoNight, isDayAtUnit } from '../game/dayNight.js';
import { cycleFraction } from '../game/dayPhase.js';

const NIGHTFALL = 0.5;
const sec = (s: number) => (s * GAME_UNITS_PER_SECOND) / CYCLE_UNITS; // game seconds as a share of the cycle

/** Play the clock as the game does, a tick a second from `from` game units for `seconds`, the sky following every frame.
 *  `nights` is the count the clock starts with. Returns every frame's [sky's fraction, blood]. */
function play({ from, seconds, nights, rushFrom = Infinity, fps = 30 }: { from: number; seconds: number; nights: number; rushFrom?: number; fps?: number }) {
  const state = { worldSeed: 42, nightCount: nights, gameTime: from, isDay: isDayAtUnit(from) };
  const sky = makeSkyClock();
  const out: [number, number][] = [];
  for (let s = 0; s < seconds; s++) {
    const rush = s >= rushFrom && !state.isDay;
    const rate = rush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND;
    for (let i = 0; i < fps; i++) {
      const f = cycleFraction(followSkyClock(sky, state.gameTime, 1 / fps, rate));
      out.push([f, bloodAt(state, f)]);
    }
    const next = state.gameTime + rate;
    if (crossedIntoNight(state.gameTime, next)) state.nightCount += 1;
    state.gameTime = next;
    state.isDay = isDayAtUnit(next);
  }
  return out;
}
const worstStep = (frames: [number, number][]) => Math.max(...frames.slice(1).map(([, b], i) => Math.abs(b - frames[i][1])));

describe('how much of the blood moon is in the sky', () => {
  it('starts on the horizon before the horn, is whole ten seconds after nightfall, holds all night and is gone by morning', () => {
    expect(bloodRamp(NIGHTFALL - sec(25))).toBe(0);
    expect(bloodRamp(NIGHTFALL - sec(8))).toBeGreaterThan(0.1);
    expect(bloodRamp(NIGHTFALL - sec(1))).toBeLessThan(0.9);
    for (let f = NIGHTFALL + sec(10.5); f <= 0.95; f += 0.005) expect(bloodRamp(f), `f ${f}`).toBe(1);
    expect(bloodRamp(0)).toBeLessThan(0.3);
    for (let f = 0.02; f < 0.45; f += 0.01) expect(bloodRamp(f), `f ${f}`).toBe(0);
    for (const junk of [NaN, undefined, null, 'x']) expect(bloodRamp(junk as number)).toBe(0);
  });

  it('comes in and drains with no step where the clock counts a night or turns the day over', () => {
    const [dusk, dawn] = [play({ from: CYCLE_UNITS * 0.44, seconds: 60, nights: FIRST_BLOOD_NIGHT - 1 }),
      play({ from: CYCLE_UNITS * 0.93, seconds: 60, nights: FIRST_BLOOD_NIGHT })];
    for (const frames of [dusk, dawn]) {
      expect(Math.max(...frames.map(([, b]) => b)), 'SETUP: no red night was played').toBe(1);
      expect(Math.min(...frames.map(([, b]) => b))).toBe(0);
      expect(worstStep(frames)).toBeLessThan(0.01);
    }
  });

  it('drains through a dawn rush too, with the sunrise it brings', () => {
    const frames = play({ from: CYCLE_UNITS * 0.8, seconds: 16, nights: FIRST_BLOOD_NIGHT, rushFrom: 2 });
    expect(frames[0][1]).toBe(1);
    expect(frames[frames.length - 1][1]).toBe(0);
    expect(worstStep(frames)).toBeLessThan(0.05);
  });

  it('leaves the other nights alone: the one before, and the next', () => {
    expect(play({ from: CYCLE_UNITS * 0.44, seconds: 60, nights: 1 }).every(([, b]) => b === 0)).toBe(true);
    expect(play({ from: CYCLE_UNITS * 0.44, seconds: 60, nights: FIRST_BLOOD_NIGHT }).every(([, b]) => b === 0)).toBe(true);
  });
});
