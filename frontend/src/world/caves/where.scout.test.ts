import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { caveFound, caveIn, cavesKnown, lookedOverBy } from './where.ts';
import { climateNoise, seedClimate } from '../climate.ts';

beforeAll(() => { seedClimate(4711); });
afterEach(() => { lookedOverBy(null); vi.useRealTimers(); });

it('has another thread look over a square at a time, and none here', () => {
  const noise = climateNoise(), asked: [number, number][] = [];
  lookedOverBy((_, i, j) => { asked.push([i, j]); return true; });
  expect(cavesKnown(noise, 2000, 2000, 100)).toBe(false);
  expect(cavesKnown(noise, 2000, 2000, 100)).toBe(false);
  expect(asked).toHaveLength(1);
  for (let n = 0; n < 9 && !cavesKnown(noise, 2000, 2000, 100); n++) { const [i, j] = asked.at(-1)!; caveFound(noise, i, j, null); }
  expect(cavesKnown(noise, 2000, 2000, 100)).toBe(true);
  expect(new Set(asked.map(String)).size).toBe(asked.length);
  expect(caveIn(noise, ...asked[0]!)).toBe(null); // the answer is the one that was given
});

it('looks one over here where no answer comes', () => {
  vi.useFakeTimers();
  const noise = climateNoise();
  lookedOverBy(() => true);
  let n = 0;
  while (!cavesKnown(noise, -2000, 2000, 60) && n++ < 40) vi.advanceTimersByTime(4100);
  expect(n).toBeLessThan(40);
});
