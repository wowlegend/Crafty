// voices.ts — what the missions' sounds are made with, and the few they share. A mission's own are in missions/<id>/voices.ts;
// all are registered into the bank when their chunk installs. The mix by ear is Kevin's.
import { limitPeak } from '../audio/headroom.js';
import type { Voices } from './types.ts';

export const TAU = 2 * Math.PI;
export const noise = () => Math.random() * 2 - 1;

/** `fn` as a buffer: the sample at `t` seconds, `k` of the way through. */
export function synth(ctx: BaseAudioContext, seconds: number, fn: (t: number, k: number) => number, peak = 0.9) {
  if (!ctx) return null;
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / ctx.sampleRate, i / n);
  limitPeak(d, peak);
  return buffer;
}

// A bell's partials over its hum note: [ratio, loudness, how fast it dies]. The minor third is what makes it a bell.
const PARTIALS = [[0.5, 0.5, 0.7], [1, 0.8, 1], [1.2, 0.5, 1.4], [1.5, 0.28, 1.9], [2, 0.5, 2.2], [2.67, 0.2, 3.4], [4.1, 0.14, 5.5]];
export const bell = (f: number, t: number, decay: number) => bellAt(TAU * f * t, t, decay);
/** A bell whose hum note stands at `phase` radians, for one whose pitch moves (audio/phase.js makePhaseAccumulator). */
export const bellAt = (phase: number, t: number, decay: number) => {
  let v = 0;
  for (const [r, a, d] of PARTIALS) v += a * Math.sin(phase * r + r) * Math.exp(-t * decay * d);
  return v + noise() * 0.5 * Math.exp(-t * 90);
};

/** The voices every mission may play, `(ctx) => AudioBuffer`, by name. */
export const MISSION_VOICES = {
  splash: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.7, (t, k) => { lp += (noise() - lp) * (0.5 * (1 - k) + 0.05); return lp * Math.min(1, t * 60) * Math.exp(-t * 6) * 0.8; });
  },
  gateOpen: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.2, (t, k) => { lp += (noise() - lp) * 0.06; return (lp * 3 * (0.6 + 0.4 * Math.sin(TAU * 11 * t)) + 0.2 * Math.sin(TAU * 44 * t)) * Math.sin(Math.PI * k) * 0.7; });
  },
  // Four notes up, the last a bell's.
  missionWon: (ctx) => synth(ctx, 2.8, (t, k) => {
    let v = 0;
    [392, 494, 587, 784].forEach((f, i) => { const s = t - i * 0.17; if (s > 0) v += bell(f, s, i === 3 ? 1.6 : 4.5) * 0.4; });
    return v * (1 - k);
  }),
} satisfies Voices;
