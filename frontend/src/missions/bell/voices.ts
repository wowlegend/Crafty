import { bell } from '../voices.ts';
import { noise, synth } from '../../audio/synth.ts';
import { TAU } from '../../utils/maths.ts';
import { makePhaseAccumulator } from '../../audio/phase.js';
import type { Voices } from '../types.ts';

/** The Sunken Bell's voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  tideBell: (ctx) => synth(ctx, 2.6, (t, k) => bell(392, t, 1.5) * 0.5 * (1 - k)),
  greatBell: (ctx) => synth(ctx, 6, (t, k) => (bell(98, t, 0.5) + 0.4 * Math.sin(TAU * 49 * t) * Math.exp(-t * 0.6)) * 0.6 * (1 - k)),
  // The Toll in the player's hand: the same bell, struck and thrown outward.
  toll: (ctx) => synth(ctx, 1.6, (t, k) => (bell(196, t, 2.6) * 0.5 + noise() * 0.3 * Math.exp(-t * 14)) * (1 - k)),
  clang: (ctx) => synth(ctx, 0.5, (t) => (Math.sin(TAU * 1240 * t) * 0.4 + Math.sin(TAU * 1893 * t) * 0.3 + noise() * 0.4 * Math.exp(-t * 60)) * Math.exp(-t * 14)),
  crustCrack: (ctx) => {
    const crumbs = makePhaseAccumulator(ctx.sampleRate), thud = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 0.9, (t, k) => {
      const chips = noise() * (Math.sin(crumbs(23 - 11.5 * k)) > 0.6 ? 1 : 0.15);
      return (chips * Math.exp(-t * 4.5) + Math.sin(thud(90 - 40 * k)) * Math.exp(-t * 7)) * 0.7;
    });
  },
  // The water on its way: a low rush that swells and settles.
  tideTurn: (ctx) => {
    let lp = 0;
    const deep = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 3.6, (t, k) => {
      lp += (noise() - lp) * (0.03 + 0.05 * Math.sin(Math.PI * k));
      return (lp * 3.2 + 0.12 * Math.sin(deep(38 + 6 * Math.sin(3 * t)))) * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.7 * 0.6;
    });
  },
} satisfies Voices;
