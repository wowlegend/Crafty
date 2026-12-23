import { expect, it } from 'vitest';
import { steadyNoise } from './noise.ts';

it('noise that loops is as loud at its end as at its start: a fading buffer pulsed every two seconds', () => {
  const data = [];
  const ctx = { sampleRate: 8000, createBuffer: (_c, n) => ({ getChannelData: () => { data[0] ??= new Float32Array(n); return data[0]; } }) };
  steadyNoise(ctx, 2);
  const loud = (a, b) => Math.sqrt(data[0].slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
  expect(data[0]).toHaveLength(16000);
  expect(loud(15000, 16000) / loud(0, 1000)).toBeCloseTo(1, 0);
  expect(loud(0, 1000)).toBeGreaterThan(0.5);
});
