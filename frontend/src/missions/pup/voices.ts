import { bell } from '../voices.ts';
import { noise, synth } from '../../audio/synth.ts';
import { TAU } from '../../utils/maths.ts';
import type { Voices } from '../types.ts';

/** The storm hounds' voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // The storm hounds: a long howl that climbs and falls, a small yip, a whimper, and the shout of one that has grown.
  stormHowl: (ctx) => {
    let ph = 0;
    return synth(ctx, 3.4, (t, k) => {
      const f = 210 + 190 * Math.min(1, t * 1.6) - 120 * Math.max(0, k - 0.6) / 0.4 + 5 * Math.sin(TAU * 5.2 * t);
      ph += (TAU * f) / ctx.sampleRate;
      return (Math.sin(ph) + 0.45 * Math.sin(2 * ph + 0.4) + 0.2 * Math.sin(3 * ph) + noise() * 0.05) * 0.5 * Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 0.6;
    });
  },
  pupYip: (ctx) => {
    let ph = 0;
    return synth(ctx, 0.3, (t, k) => { ph += (TAU * (520 + 900 * Math.sin(Math.PI * Math.min(1, k * 1.6)))) / ctx.sampleRate; return (Math.sin(ph) + 0.4 * Math.sin(2 * ph)) * 0.5 * Math.min(1, t * 90) * (1 - k) ** 1.4; });
  },
  whimper: (ctx) => {
    let ph = 0;
    return synth(ctx, 1.3, (t) => {
      const u = (t % 0.62) / 0.62;
      ph += (TAU * (880 - 330 * u + 18 * Math.sin(TAU * 9 * t))) / ctx.sampleRate;
      return Math.sin(ph) * 0.5 * Math.sin(Math.PI * u) ** 0.8 * (t < 1.24 ? 1 : 0);
    });
  },
  pupGrew: (ctx) => synth(ctx, 2.4, (t, k) => {
    let v = 0;
    [293.66, 440, 587.33, 880].forEach((f, i) => { const s = t - i * 0.12; if (s > 0) v += bell(f, s, 1.3) * 0.26; });
    return (v + noise() * 0.25 * Math.exp(-t * 5)) * (1 - k);
  }),
} satisfies Voices;
