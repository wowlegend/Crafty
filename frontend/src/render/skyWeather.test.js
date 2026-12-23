import { describe, it, expect, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { skyWeather, weatherTheAir } from './skyWeather.js';
import { holdWeather, advanceWeather } from './weatherFront.js';
import { WEATHER, WEATHER_FIELDS } from '../game/weather.js';
import { sampleSkyPalette } from './skyPalette.js';

const TEMPERATE = { cold: 0, dry: 0 };
const run = (seconds, country = TEMPERATE) => { for (let i = 0; i < seconds * 10; i++) advanceWeather({ gameTime: 0, seed: 1, delta: 0.1, country }); };
afterEach(() => { holdWeather(null); advanceWeather({ gameTime: 0, seed: 1, delta: 0, country: TEMPERATE, snap: true }); });

describe('the weather over the player', () => {
  it('a front falls as rain on temperate land, snow in the cold and blown sand in the desert', () => {
    holdWeather('storm');
    run(20);
    expect([skyWeather.rain > 0.9, skyWeather.snow < 0.05, skyWeather.dust < 0.05]).toEqual([true, true, true]);
    run(40, { cold: 1, dry: 0 });
    expect([skyWeather.rain < 0.05, skyWeather.snow > 0.9, skyWeather.dust < 0.05]).toEqual([true, true, true]);
    run(40, { cold: 0, dry: 1 });
    expect([skyWeather.rain < 0.05, skyWeather.snow < 0.05, skyWeather.dust > 0.9]).toEqual([true, true, true]);
  });

  it('the ground wets within a minute of rain and is dry again some minutes after', () => {
    holdWeather('storm');
    run(1);
    run(60);
    expect(skyWeather.wetness).toBe(1);
    holdWeather('fair');
    run(60);
    expect(skyWeather.wetness).toBeGreaterThan(0.3);
    run(200);
    expect(skyWeather.wetness).toBe(0);
  });

  it('opens as fair as the plan\'s own fair day', async () => {
    vi.resetModules();
    const { skyWeather: opened } = await import('./skyWeather.js');
    for (const f of WEATHER_FIELDS) expect(opened[f], f).toBe(WEATHER.fair[f]);
  });

  it('refuses a kind it does not know', () => {
    expect(() => holdWeather('drizzle')).toThrow(TypeError);
  });

  it('fair weather leaves the hour\'s air exactly as the colour script wrote it', () => {
    const air = () => ({ fog: { color: new THREE.Color(0.4, 0.5, 0.6), density: 0.001 }, sky: { top: new THREE.Color(0, 0, 1), mid: new THREE.Color(0, 1, 1), horizon: new THREE.Color(1, 1, 1) } });
    expect(weatherTheAir(air())).toEqual(air());
  });
});

describe('the sky\'s colours', () => {
  it('ease through the whole day with no step', () => {
    let last = null;
    for (let i = 0; i <= 2400; i++) {
      const p = sampleSkyPalette(i / 2400);
      for (const [k, c] of Object.entries(p)) {
        if (last) for (const ch of ['r', 'g', 'b']) expect(Math.abs(c[ch] - last[k][ch]), `${k} at ${i}`).toBeLessThan(0.03);
      }
      last = Object.fromEntries(Object.entries(p).map(([k, c]) => [k, c.clone()]));
    }
  });
});
