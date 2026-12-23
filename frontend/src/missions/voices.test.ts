import { afterEach, describe, expect, it, vi } from 'vitest';
import { VOICES as BELL } from './bell/voices.ts';
import { VOICES as MIRROR } from './mirror/voices.ts';
import { VOICES as TOWER } from './tower/voices.ts';

const RATE = 8000;
const ctx = {
  sampleRate: RATE,
  createBuffer: (_n: number, length: number) => { const d = new Float32Array(length); return { getChannelData: () => d }; },
} as unknown as BaseAudioContext;

/** The pitch of a voice from `a` to `b` seconds, by its upward zero crossings, with its noise hushed. */
function pitch(make: (ctx: BaseAudioContext) => AudioBuffer | null, a: number, b: number) {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const d = make(ctx)!.getChannelData(0);
  const ups: number[] = [];
  for (let i = Math.floor(a * RATE); i < b * RATE; i++) if (d[i - 1] < 0 && d[i] >= 0) ups.push(i - 1 + d[i - 1] / (d[i - 1] - d[i]));
  return ((ups.length - 1) * RATE) / (ups[ups.length - 1] - ups[0]);
}

describe('a mission voice whose pitch moves goes as far as it is written, and no further', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it('the Gloam wakes on a climb from 60 to 90 Hz', () => {
    expect(pitch(MIRROR.shadeWake, 2, 2.2)).toBeCloseTo(88.6, 0);
  });
  it('the crust breaks on a thud that sinks from 90 to 50 Hz, not into silence', () => {
    expect(pitch(BELL.crustCrack, 0.7, 0.9)).toBeCloseTo(54.4, 0);
  });
  it('the tower\'s stone lands on a thud that sinks from 70 to 40 Hz, not to 10 and back up', () => {
    expect(pitch(TOWER.stoneLand, 0.05, 0.2)).toBeCloseTo(51, -1);
  });
});
