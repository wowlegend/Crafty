import { TAU, bell, noise, synth } from '../voices.js';
import type { Voices } from '../types.ts';

/** The Upside-Down Tower's voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // The whole tower going over: stone grinding on stone, a rush of air that swells and drops, sand poured from end to end,
  // and the thump of everything loose coming down.
  towerTurn: (ctx) => {
    let low = 0, air = 0, last = 0;
    return synth(ctx, 2.4, (t, k) => {
      const n = noise();
      low += (n - low) * 0.035;
      air += (n - air) * (0.05 + 0.3 * Math.sin(Math.PI * Math.min(1, t / 1.1)) ** 2);
      const sand = (n - last) * 0.09; last = n;
      const swell = Math.sin(Math.PI * Math.min(1, t / 1.15)) ** 1.2;
      const thump = t > 0.8 ? Math.sin(TAU * (62 - 26 * Math.min(1, (t - 0.8) * 4)) * (t - 0.8)) * Math.exp(-(t - 0.8) * 7) : 0;
      return (low * 3.6 * (0.7 + 0.3 * Math.sin(TAU * 13 * t)) * swell + air * 0.55 * swell + sand * (1 - k) + 0.2 * Math.sin(TAU * (46 + 40 * swell) * t) * swell + thump * 0.9) * 0.75;
    });
  },
  // A blow on an hourglass: a clear glass note with a shimmer over it.
  glassRing: (ctx) => synth(ctx, 1.4, (t, k) => (bell(1318, t, 3.2) * 0.3 + bell(1976, t, 5) * 0.16 + Math.sin(TAU * 2637 * t) * Math.exp(-t * 6) * 0.08) * (1 - k)),
  stoneRoll: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.62, (t, k) => { lp += (noise() - lp) * 0.09; return (lp * 2.6 * (0.6 + 0.4 * Math.sin(TAU * 17 * t)) + 0.2 * Math.sin(TAU * 58 * t)) * Math.sin(Math.PI * Math.min(1, k * 1.1)) ** 0.6 * 0.8; });
  },
  stoneLand: (ctx) => {
    let lp = 0;
    return synth(ctx, 1.1, (t) => { lp += (noise() - lp) * 0.14; return (Math.sin(TAU * (70 - 30 * Math.min(1, t * 5)) * t) * Math.exp(-t * 6) + lp * 1.8 * Math.exp(-t * 9)) * 0.9; });
  },
  plateDown: (ctx) => synth(ctx, 1.1, (t, k) => (Math.sin(TAU * 88 * t) * Math.exp(-t * 16) * 0.8 + noise() * Math.exp(-t * 40) * 0.3 + (t > 0.18 ? bell(659, t - 0.18, 3.4) * 0.3 : 0) + (t > 0.32 ? bell(988, t - 0.32, 3) * 0.26 : 0)) * (1 - k)),
  // A very old thing breathing in, and groaning as it gets up.
  tortoiseWake: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.6, (t, k) => {
      lp += (noise() - lp) * (0.02 + 0.05 * Math.sin(Math.PI * k));
      const f = 58 + 26 * Math.sin(Math.PI * k) + 3 * Math.sin(TAU * 5.5 * t);
      const throat = Math.sign(Math.sin(TAU * f * t)) * 0.12 + Math.sin(TAU * f * t) * 0.4 + Math.sin(TAU * f * 2.02 * t) * 0.22;
      return (throat * (0.6 + 0.4 * Math.sin(TAU * 19 * t)) + lp * 1.6) * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.8 * 0.8;
    });
  },
  tortoiseStomp: (ctx) => {
    let lp = 0;
    return synth(ctx, 1.5, (t) => { lp += (noise() - lp) * 0.1; return (Math.sin(TAU * (54 - 22 * Math.min(1, t * 4)) * t) * Math.exp(-t * 4) + lp * 2 * Math.exp(-t * 5)) * 0.95; });
  },
} satisfies Voices;
