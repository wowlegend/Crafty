import { it, expect, vi } from 'vitest';
import { makePhaseAccumulator } from './phase.js';
import { VOICES } from './synthVoices.js';
import { NIGHT_VOICES } from '../night/voices.js';

const rate = 44100;
const ctx = { sampleRate: rate, createBuffer(_, n) { const data = new Float32Array(n); return { length: n, getChannelData: () => data }; } };

it('a pitch that steps moves the wave on without a jump: a jump is a click', () => {
  const turn = makePhaseAccumulator(48000);
  expect(turn(392)).toBe(0);
  for (let i = 0; i < 100; i++) turn(392);
  const before = turn(392), step = turn(523.25) - before;
  expect(step).toBeCloseTo((2 * Math.PI * 392) / 48000, 9);
});

// [voice, its declared pitch from, to]: each sweeps evenly over the whole buffer.
const SWEEPS = [
  ['heavyReady', 900, 2300], ['uiClose', 620, 400], ['grab', 220, 520], ['hurl', 600, 150], ['defeat', 200, 80],
  ['windupHusk', 105, 150], ['windupDuskhound', 170, 230], ['windupMossBrute', 52, 74], ['windupBowDraw', 300, 540],
];
it.each(SWEEPS)('%s ends near the pitch it is written to end at', (name, from, to) => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // no noise in it: the tone alone
  const d = (VOICES[name] ?? NIGHT_VOICES[name])(ctx).getChannelData();
  vi.restoreAllMocks();
  // The strongest pitch in the last quarter but its very end, where the voice has died away.
  const a = Math.floor(d.length * 0.72), b = Math.floor(d.length * 0.95);
  let best = 0, heard = 0;
  for (let f = 15; f < 3000; f += 5) {
    let re = 0, im = 0;
    for (let i = a; i < b; i++) { const w = (2 * Math.PI * f * i) / rate; re += d[i] * Math.cos(w); im += d[i] * Math.sin(w); }
    if (re * re + im * im > best) { best = re * re + im * im; heard = f; }
  }
  const [lo, hi] = from < to ? [from + (to - from) * 0.6, to * 1.05] : [to * 0.75, from + (to - from) * 0.6];
  expect(heard, `${from} to ${to} Hz, heard ${heard} near its end`).toBeGreaterThanOrEqual(lo);
  expect(heard, `${from} to ${to} Hz, heard ${heard} near its end`).toBeLessThanOrEqual(hi);
});
