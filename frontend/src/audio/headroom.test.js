import { it, expect } from 'vitest';
import { limitPeak } from './headroom.js';

const peakOf = (d) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

it('brings a buffer that peaks past the limit down to it, whole, and leaves a quieter one alone', () => {
  const loud = Float32Array.from([0.5, -2, 1, 0]);
  limitPeak(loud, 0.98);
  expect(peakOf(loud)).toBeCloseTo(0.98, 6);
  expect([loud[0], loud[2]].map((v) => v / -loud[1]), 'the samples lost their proportions').toEqual([0.25, 0.5].map((v) => expect.closeTo(v, 5)));
  const quiet = Float32Array.from([0.1, -0.7, 0.3]);
  limitPeak(quiet, 0.98);
  expect([...quiet]).toEqual([...Float32Array.from([0.1, -0.7, 0.3])]);
});
