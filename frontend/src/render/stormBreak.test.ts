import { expect, test } from 'vitest';
import { WEATHER } from '../game/weather.ts';
import { makeSkyFrame, sampleMood } from './mood.ts';
import { makeBreak, stormBreak } from './stormBreak.ts';

const over = (kind: keyof typeof WEATHER, cycle: number, boss = 0, more = {}) =>
  stormBreak(sampleMood(0.9, cycle, makeSkyFrame()), { ...WEATHER[kind], snow: 0, dust: 0, ...more }, boss, makeBreak());

test('a storm ends on the side its light comes from, by day and by night, and a fair sky has no end', () => {
  const day = over('storm', 0.25), night = over('storm', 0.75), sun = sampleMood(0.9, 0.25).sunDir;
  expect(day.much).toBeGreaterThan(0.9);
  expect(day.x * sun[0] + day.z * sun[2]).toBeGreaterThan(0);
  expect(Math.hypot(day.x, day.z)).toBeCloseTo(1);
  expect(night.much).toBeGreaterThan(0.9);
  expect(night.color.g).toBeLessThan(day.color.g * 0.3);
  expect(over('fair', 0.25).much).toBe(0);
  expect(over('rain', 0.25).much).toBeLessThan(0.5);
  expect(over('storm', 0.25, 1).much).toBe(0);
  expect(over('storm', 0.25, 0, { snow: 1 }).much).toBeLessThan(0.3);
});
