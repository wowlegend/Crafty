import { describe, expect, it } from 'vitest';
import { LIGHT, lightAt, SONG, songOf, songsOf } from './rules.ts';
import { LANDS_AT, singerAt } from './shape.ts';
import { TRIALS } from './trials.ts';

const isle = { land: 'meadow', trial: 'song', prize: 'coins', seed: 5150 };
describe('the stones that sing', () => {
  it('are answered by striking them as they sang, and begin a song again at a wrong one', () => {
    let now = 0;
    const w = { isle, at: 2, legs: 0, now: () => now, players: () => [hero], up: () => [], spot: (p) => ({ x: p.x, y: 0, z: p.z }), sound() {} }, going = TRIALS.song(w), hero = { x: 0, h: 0, z: 14, self: true, id: 1 };
    const strike = (i) => { const p = singerAt(i, SONG.stones); return going.used({ x: p.x, h: 0, z: p.z + 1 }); };
    const listen = () => { for (let k = 0; k < 400 && going.view().line !== 'lanterns.song.answer'; k++) { now += 50; going.frame(0.05); going.tick(); } expect(going.view().line).toBe('lanterns.song.answer'); };
    listen();
    strike((songOf(isle, 0)[0] + 1) % SONG.stones);
    expect(going.view().line).toBe('lanterns.song.listen');
    songsOf(0).forEach((n, round) => {
      listen(); expect(going.tick()).toBe(false); for (const i of songOf(isle, round)) { expect(strike(i)).toBe(true); now += 200; }
      if (round) return;
      // They sing on once whoever struck the last stone has stepped back from it.
      Object.assign(hero, singerAt(0, 4)); for (let k = 0; k < 40; k++) { now += 50; going.tick(); } expect(going.view().line).toBe('lanterns.song.back'); Object.assign(hero, { x: 0, z: 14 });
    });
    expect(going.tick()).toBe(true);
  });
  it('stand before whoever lands, and sing again by themselves to one who does not answer', () => {
    for (let i = 0; i < SONG.stones; i++) { const p = singerAt(i, SONG.stones); expect(Math.atan2(Math.abs(p.x - LANDS_AT.x), LANDS_AT.z - p.z)).toBeLessThan(0.65); if (i) expect(p.x).toBeGreaterThan(singerAt(i - 1, SONG.stones).x + 2); }
    let now = 0, sung = 0;
    const going = TRIALS.song({ isle, at: 2, legs: 0, up: () => [], players: () => [], now: () => now, spot: (p) => ({ x: p.x, y: 0, z: p.z }), sound() { sung += 1; } });
    for (let k = 0; k < 20 * 20; k++) { now += 50; going.frame(0.05); going.tick(); }
    expect(sung).toBe(2 * songsOf(0)[0]);
  });
});

describe('the light that walks', () => {
  /** A light with somebody in it or not, for `secs`, and one more of those who came falling every so many seconds. */
  const full = (secs, inIt, falls = 0) => {
    let now = 0;
    const isle = { seed: 77, land: 'snow', trial: 'light', prize: 'coins' }, me = { x: 0, h: 9, z: 0, self: true };
    const going = TRIALS.light({ isle, at: 0, many: 1, now: () => now, players: () => [me], up: () => [], spot: (p) => ({ x: p.x, y: 0, z: p.z }), sound() {}, send() {}, remove() {} });
    for (let t = 0.25; t <= secs; t += 0.25) { now = t * 1000; const p = lightAt(77, now); Object.assign(me, inIt ? p : { x: 60, z: 60 }); going.tick(); if (falls && t % falls === 0) going.fell({ x: p.x + 1, h: 0, z: p.z }); }
    return going.view().share;
  };
  it('is kept by standing in it, on foot or on wings, and by whoever falls in it, and never runs dry', () => {
    expect(full(LIGHT.secs / 2, true)).toBeCloseTo(0.5, 1);
    expect(full(10, false)).toBe(0);
    expect(full(8, false, 2)).toBeCloseTo(4 * LIGHT.feeds, 5);
    expect(full(LIGHT.secs / 2, true, 2)).toBeGreaterThan(0.7);
  });
});
