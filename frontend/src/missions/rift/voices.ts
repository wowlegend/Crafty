import { bell } from '../voices.ts';
import { noise, synth } from '../../audio/synth.ts';
import { TAU } from '../../utils/maths.ts';
import { makePhaseAccumulator } from '../../audio/phase.js';
import type { Voices } from '../types.ts';

/** The Rift's voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // The beam: a chord that climbs as it carries.
  riftRise: (ctx) => {
    const ph = [0, 0, 0];
    return synth(ctx, 2.6, (t, k) => {
      let v = 0;
      [110, 164.8, 220].forEach((f, i) => { ph[i] += (TAU * f * (1 + 1.1 * k * k)) / ctx.sampleRate; v += Math.sin(ph[i] + 0.6 * Math.sin(ph[i] * 2)) * (0.34 - i * 0.06); });
      return (v + noise() * 0.1 * k) * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.6;
    });
  },
  riftLand: (ctx) => {
    const thud = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 1.1, (t) => (Math.sin(thud(62 * Math.exp(-t * 1.5))) + noise() * 0.4 * Math.exp(-t * 14)) * Math.exp(-t * 4));
  },
  // A wave: a horn blown under the rock.
  riftOpens: (ctx) => {
    let ph = 0, low = 0;
    return synth(ctx, 2.2, (t, k) => {
      const f = 73.4 * (1 + 0.5 * Math.min(1, Math.max(0, t - 0.45) * 6)) + Math.sin(TAU * 5 * t) * 0.7;
      ph += (TAU * f) / ctx.sampleRate;
      low += (noise() - low) * 0.05;
      let v = 0;
      for (let n = 1; n < 9; n++) v += Math.sin(ph * n) / (n * (1 + 0.25 * n * (1 - Math.min(1, t * 3))));
      return (v * 0.5 + low * 1.5) * Math.min(1, t * 14) * (1 - k) ** 0.7;
    });
  },
  powerTaken: (ctx) => synth(ctx, 1.6, (t, k) => {
    let v = 0;
    [392, 587.3, 784, 1174.7].forEach((f, i) => { const s = t - i * 0.06; if (s > 0) v += bell(f, s, 1.8) * 0.24; });
    return (v + Math.sin(TAU * 98 * t) * 0.4 * Math.exp(-t * 5)) * (1 - k);
  }),
  riftFall: (ctx) => {
    let ph = 0;
    return synth(ctx, 1.7, (t, k) => { ph += (TAU * (330 * Math.exp(-t * 1.6) + 40)) / ctx.sampleRate; return (Math.sin(ph) * 0.6 + Math.sin(ph * 1.5) * 0.25 + noise() * 0.18 * (1 - k)) * (1 - k) ** 1.2; });
  },
} satisfies Voices;
