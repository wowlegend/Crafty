import { describe, expect, it } from 'vitest';
import { DANCES } from '../game/dances.ts';
import { makeTune } from './tunes.ts';

const RATE = 22050;
describe('the tunes', () => {
  for (const { id, beats } of DANCES) it(`${id}: is as long as was asked, never clips, and goes round without a gap or a click`, () => {
    const seconds = beats * 0.5, s = makeTune(id, seconds, beats, RATE);
    expect(s.length).toBe(Math.round(seconds * RATE));
    let top = 0, sum = 0, steep = 0;
    for (let i = 0; i < s.length; i++) { const v = s[i]!; top = Math.max(top, Math.abs(v)); sum += v * v; if (i) steep = Math.max(steep, Math.abs(v - s[i - 1]!)); }
    expect(top).toBeLessThan(1);
    expect(Math.sqrt(sum / s.length)).toBeGreaterThan(0.04);
    expect(Math.abs(s[0]! - s[s.length - 1]!)).toBeLessThanOrEqual(steep);
    for (let i = 0; i < 8; i++) { const from = Math.floor(s.length * i / 8), to = Math.floor(s.length * (i + 1) / 8); let e = 0; for (let k = from; k < to; k++) e += s[k]! ** 2; expect(Math.sqrt(e / (to - from)), `part ${i + 1} of 8`).toBeGreaterThan(0.015); }
  });
});
