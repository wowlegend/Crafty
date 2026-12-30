import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MIN_STRIKE_GAP_MS, STRIKE_SPREAD_MS, FLASH_ATTACK_MS, FLASH_END_MS, FLASH_PEAK, nextStrikeIn, flashAt, flashLight, thunderDelayMs, hemiWithFlash } from '../../src/game/lightning.js';

describe('lightning', () => {
  it('strikes no closer together than it may, and never under a clear sky', () => {
    const gaps = Array.from({ length: 500 }, (_, i) => nextStrikeIn(() => i / 500, { storm: true }));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MIN_STRIKE_GAP_MS);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(MIN_STRIKE_GAP_MS + STRIKE_SPREAD_MS);
    expect(nextStrikeIn(Math.random, { storm: false })).toBe(Infinity);
  });

  it('flashes within 60 ms and is dark again at its end; a player who wants none of it sees none', () => {
    const lit = Array.from({ length: 13 }, (_, i) => flashAt(i * 5));
    expect([lit[0], Math.max(...lit) > 0.9]).toEqual([0, true]);
    // One flash and no second inside it: the whole view lights up with it.
    for (let t = FLASH_ATTACK_MS; t < FLASH_END_MS; t += 5) expect(flashAt(t + 5)).toBeLessThanOrEqual(flashAt(t));
    for (const t of [-5, FLASH_END_MS, FLASH_END_MS + 1, 60000]) expect(flashAt(t), `${t} ms`).toBe(0);
    expect([flashLight(40, 1), flashLight(40, 0.5), flashLight(40, 0)]).toEqual([expect.closeTo(FLASH_PEAK, 6), expect.closeTo(FLASH_PEAK / 2, 6), 0]);
  });

  it('lights the land white from above at night, where more of the night\'s own blue would not be seen, and leaves the light from below', () => {
    const sky = new THREE.Color('#2E4A6E'), ground = new THREE.Color('#303a50'), white = new THREE.Color('#ffffff');
    const light = () => ({ color: new THREE.Color(), groundColor: new THREE.Color(), intensity: 0 });
    const calm = hemiWithFlash(light(), sky, ground, 0.5, 0, white), lit = hemiWithFlash(light(), sky, ground, 0.5, 1, white);
    expect([calm.color.getHexString(), calm.intensity]).toEqual([sky.getHexString(), 0.5]);
    const added = ['r', 'g', 'b'].map((k) => lit.color[k] * lit.intensity - calm.color[k] * calm.intensity);
    expect(Math.min(...added)).toBeGreaterThan(0.5);
    expect(Math.max(...added) - Math.min(...added)).toBeLessThan(1e-6);
    expect(lit.groundColor.r * lit.intensity).toBeCloseTo(ground.r * 0.5, 6);
  });

  it('is heard a second later for every 343 m', () => {
    expect([thunderDelayMs(343), thunderDelayMs(686), thunderDelayMs(0)]).toEqual([expect.closeTo(1000, 6), expect.closeTo(2000, 6), 0]);
  });
});
