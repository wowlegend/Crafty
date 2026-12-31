import { describe, it, expect } from 'vitest';
import { bloodAt, bloodRamp, installBloodSky } from './bloodSky.ts';
import { sampleMood, makeSkyFrame } from './mood.ts';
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

installBloodSky();
describe('the sky of a blood moon', () => {
  const NIGHT = [0.53, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.94];
  const held = (f: number, blood: number, mood = 0) => sampleMood(mood, f, makeSkyFrame(), blood);

  it('is red where the moon reaches: its light, its edge and the horizon, under a sky near black, and the shade stays cool', () => {
    for (const f of NIGHT.slice(2)) {
      const m = held(f, 1), plain = held(f, 0);
      for (const c of [m.keyColor, m.rim, m.skyHorizon]) expect(c.r).toBeGreaterThan(1.5 * Math.max(c.g, c.b));
      expect(m.hemiSky.b).toBeGreaterThan(m.hemiSky.r);
      expect(m.skyTop.r + m.skyTop.g + m.skyTop.b).toBeLessThan(plain.skyTop.r + plain.skyTop.g + plain.skyTop.b);
    }
  });

  it('the huge moon hangs low all night, its light a little higher, and both rise and set with the pale one', () => {
    for (const f of NIGHT) {
      const m = held(f, 1), plain = held(f, 0);
      expect(m.moonDir[1], `the disc at ${f}`).toBeGreaterThan(0);
      expect(m.moonDir[1]).toBeLessThan(plain.moonDir[1]);
      expect(m.keyDir[1]).toBeGreaterThan(m.moonDir[1]);
    }
    const noon = (Math.asin(held(0.75, 1).moonDir[1]) * 180) / Math.PI;
    expect(noon, 'inside a level gaze: half the 75 degree view').toBeLessThan(25);
    expect(noon, 'clear of the trees').toBeGreaterThan(12);
  });

  it('every number the sky frame carries eases from the ordinary night to the red one', () => {
    let prev: ReturnType<typeof held> | null = null;
    for (let i = 0; i <= 2400; i++) {
      const f = (0.44 + (i / 2400) * 0.6) % 1, m = held(f, bloodRamp(f));
      if (prev) for (const k of ['ambient', 'hemiSky', 'fog', 'skyTop', 'skyMid', 'skyHorizon', 'rim', 'leaf'] as const) for (const c of ['r', 'g', 'b'] as const) {
        expect(Math.abs(m[k][c] - prev[k][c]), `${k}.${c} at ${f.toFixed(4)}`).toBeLessThan(0.025);
      }
      if (prev) expect(Math.abs(m.moonDir[1] - prev.moonDir[1])).toBeLessThan(0.01);
      prev = m;
    }
  });

  it('an ordinary night is the script\'s own: the pale rim, green woods, no red moon', () => {
    const m = held(0.75, 0);
    expect([m.leaf.r, m.leaf.b]).toEqual([m.leaf.g, m.leaf.g]); // darker by night (mood.ts LEAF_BY_NIGHT), and of no other colour
    expect([m.blood, m.bloodMoon]).toEqual([0, 0]);
  });

  it('a storm veils the red moon and never hides it; the boss\'s sky has none', () => {
    expect(held(0.75, 1, 1).bloodMoon).toBeGreaterThan(0.5);
    expect(held(0.75, 1, 1).bloodMoon).toBeLessThan(1);
    expect(held(0.75, 1, 2).bloodMoon).toBe(0);
  });
});
