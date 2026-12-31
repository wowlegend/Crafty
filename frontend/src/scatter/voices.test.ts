import { expect, it } from 'vitest';
import { STEPS } from '../game/looks.ts';
import { noteOf, TREAD_VOICES } from './voices.ts';

const rate = 8000;
const ctx = { sampleRate: rate, createBuffer: (_c: number, n: number) => { const d = new Float32Array(n); return { getChannelData: () => d, length: n }; } } as never as BaseAudioContext;

it('every kind of step has a voice of its own, soft, and ends in silence', () => {
  for (const { id } of STEPS) {
    const d = TREAD_VOICES[`tread:${id}`](ctx).getChannelData(0), peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak, id).toBeGreaterThan(0.01);
    expect(peak, id).toBeLessThanOrEqual(0.25);
    expect(Math.abs(d.at(-1)!), id).toBeLessThan(0.02);
  }
});

it('crystals ring up the scale and down again, and embers have no note', () => {
  const tune = Array.from({ length: 12 }, (_, n) => noteOf('crystals', n));
  expect(Math.max(...tune) / Math.min(...tune)).toBeCloseTo(2 ** (16 / 12));
  expect(noteOf('crystals', 12)).toBe(tune[0]);
  expect(noteOf('embers', 3, () => 0.5)).toBe(1);
});
