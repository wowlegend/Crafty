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
  });

  it('draws in [0, 1) and differs between seeds', () => {
    const a = simStream('test-seeds');
    setSimSeed(1);
    const one = take(a, 16);
    setSimSeed(2);
    const two = take(a, 16);
    expect(one).not.toEqual(two);
    for (const v of [...one, ...two]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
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

  it('gives two names two different sequences under one seed', () => {
    const a = simStream('test-name-a');
    const b = simStream('test-name-b');
    setSimSeed(9);
    expect(take(a, 8)).not.toEqual(take(b, 8));
  });

  it('gives two callers of one name the one shared stream', () => {
    expect(simStream('test-shared')).toBe(simStream('test-shared'));
    expect(simStream('test-shared')).not.toBe(simStream('test-other'));
  });

  it('refuses a seed out of range', () => {
    expect(() => setSimSeed(-1)).toThrow();
    expect(() => setSimSeed(2 ** 32)).toThrow();
    expect(() => setSimSeed(1.5)).toThrow();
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
  it('refuses a roll outside [0, 1)', () => {
    expect(() => pinSimRolls(1)).toThrow();
    expect(() => pinSimRolls(-0.1)).toThrow();
    expect(() => pinSimRolls('0.5')).toThrow();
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
