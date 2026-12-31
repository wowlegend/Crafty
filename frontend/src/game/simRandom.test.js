import { describe, it, expect } from 'vitest';
import { parseSeedParam, simSeed, setSimSeed, simStream, pinSimRolls } from './simRandom.js';

const take = (draw, n) => Array.from({ length: n }, () => draw());

describe('simRandom: one seed per run, one stream per system', () => {
  it('replays the same draws for the same seed and name', () => {
    const a = simStream('test-replay');
    setSimSeed(7);
    const first = take(a, 8);
    setSimSeed(7);
    expect(take(a, 8)).toEqual(first);
    expect(simSeed()).toBe(7);
    setSimSeed(8);
    expect(take(a, 8)).not.toEqual(first);
  });

  it('keeps one stream independent of draws taken from another', () => {
    const crit = simStream('test-crit');
    const siege = simStream('test-siege');
    setSimSeed(42);
    const alone = take(siege, 6);
    setSimSeed(42);
    take(crit, 5);
    expect(take(siege, 6)).toEqual(alone);
  });
});

describe('pinSimRolls', () => {
  it('returns the pinned roll from every stream, then resumes each where it stood', () => {
    const a = simStream('test-pin');
    setSimSeed(3);
    const whole = take(a, 6);
    setSimSeed(3);
    const before = take(a, 3);
    pinSimRolls(0.999);
    expect(take(a, 4)).toEqual([0.999, 0.999, 0.999, 0.999]);
    expect(simStream('test-pin-other')()).toBe(0.999);
    pinSimRolls(null);
    expect([...before, ...take(a, 3)]).toEqual(whole);
  });
});

describe('parseSeedParam', () => {
  it('reads ?seed= as an integer 0..2^32-1', () => {
    expect(parseSeedParam('?seed=0')).toBe(0);
    expect(parseSeedParam('?lookbook=1&seed=4294967295')).toBe(4294967295);
  });
  it('is null when absent or not a seed', () => {
    expect(parseSeedParam('')).toBeNull();
    expect(parseSeedParam('?seed=')).toBeNull();
    expect(parseSeedParam('?seed=-3')).toBeNull();
    expect(parseSeedParam('?seed=1e3')).toBeNull();
    expect(parseSeedParam('?seed=4294967296')).toBeNull();
    expect(parseSeedParam(null)).toBeNull();
  });
});
