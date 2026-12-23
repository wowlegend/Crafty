import { describe, it, expect } from 'vitest';
import { WEATHER, WEATHER_FIELDS, PLANS, planFor, weatherAt, fallsOn } from './weather.ts';
import { CYCLE_UNITS } from './dayNight.ts';

const SEEDS = [1, 12345, 987654, -7];
const at = (day, f, seed = 1) => weatherAt((day + f) * CYCLE_UNITS, seed);

describe('the weather a world has', () => {
  it('is fair all the first day and clear all the first night', () => {
    for (const seed of SEEDS) {
      for (let f = 0; f < 1; f += 0.02) {
        const w = at(0, f, seed);
        expect([w.storm, w.rain, w.fog, w.lightning], `f ${f}`).toEqual([0, 0, 0, 0]);
      }
    }
  });

  it('brings a thunderstorm on the second day, gone by dusk, with a bow behind it', () => {
    const storm = at(1, 0.32);
    expect(storm.rain).toBeGreaterThan(0.9);
    expect(storm.lightning).toBeGreaterThan(0.9);
    const after = at(1, 0.47);
    expect(after.rainbow).toBeGreaterThan(0.9);
    expect(after.rain).toBeLessThan(0.1);
  });

  it('is mostly dry, and never foul two days running', () => {
    let wet = 0, n = 0;
    for (const seed of SEEDS) {
      for (let day = 0; day < 200; day++) {
        if (day > 0) expect(PLANS[planFor(seed, day)].foul && PLANS[planFor(seed, day - 1)].foul, `seed ${seed} day ${day}`).toBeFalsy();
        for (let f = 0; f < 1; f += 0.1) { n++; if (at(day, f, seed).rain > 0.1) wet++; }
      }
    }
    expect(wet / n).toBeGreaterThan(0.02);
    expect(wet / n).toBeLessThan(0.15);
  });

  it('changes over the best part of a minute, midnight and dawn included, never at once', () => {
    const range = Object.fromEntries(WEATHER_FIELDS.map((k) => [k, Math.max(...Object.values(WEATHER).map((w) => w[k])) - Math.min(...Object.values(WEATHER).map((w) => w[k]))]));
    let last = { ...at(0, 0, 12345) };
    for (let i = 1; i < 480 * 30; i++) { // thirty days, a real second at a time
      const w = { ...weatherAt((i / 480) * CYCLE_UNITS, 12345) };
      for (const k of WEATHER_FIELDS) expect(Math.abs(w[k] - last[k]), `${k} at ${i} s`).toBeLessThanOrEqual(range[k] * 0.05 + 1e-9);
      last = w;
    }
  });

  it('is the same again for the same world and moment, and fair on a broken clock', () => {
    expect(at(9, 0.4, 5)).toEqual(at(9, 0.4, 5));
    expect(weatherAt(NaN, 5).kind).toBe('fair');
  });

  it('falls as snow in the cold, not at all on sand, as rain elsewhere', () => {
    expect([5, 4, 1, 2, 3, 99].map(fallsOn)).toEqual(['snow', 'none', 'rain', 'rain', 'rain', 'rain']);
  });
});
