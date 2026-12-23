import { TAU, noise, synth } from '../voices.ts';
import { makePhaseAccumulator } from '../../audio/phase.js';
import type { Voices } from '../types.ts';

/** The statues' secrets' voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // An owl made of stone: a short call and a long one, breath in both.
  owlCall: (ctx) => {
    const low = makePhaseAccumulator(ctx.sampleRate);
    let air = 0;
    return synth(ctx, 1.7, (t) => {
      const one = Math.sin(Math.PI * Math.min(1, Math.max(0, t / 0.22))) ** 1.4, two = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.42) / 0.95))) ** 1.2;
      const call = Math.max(one * 0.7, two), p = low(292 + 26 * two - 30 * Math.max(0, t - 0.8) + 5 * Math.sin(TAU * 13 * t) * two);
      air += (noise() - air) * 0.12;
      return (Math.sin(p) + 0.22 * Math.sin(2 * p) + 0.07 * Math.sin(3 * p) + air * 0.5) * call * 0.6;
    });
  },
  // A small gold thing in a hurry: four chirps, each a little higher.
  mouseRun: (ctx) => {
    const high = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 0.62, (t) => {
      const i = Math.min(3, Math.floor(t / 0.13)), k = (t - i * 0.13) / 0.1;
      const p = high(2100 + 260 * i + 900 * Math.sin(Math.PI * Math.min(1, k)));
      return k < 1 ? (Math.sin(p) + 0.25 * Math.sin(1.5 * p)) * Math.sin(Math.PI * k) * 0.42 : 0;
    });
  },
  // An old tin whistle, not quite in tune with itself: three notes, the last held.
  tinWhistle: (ctx) => {
    const tone = makePhaseAccumulator(ctx.sampleRate);
    let air = 0;
    return synth(ctx, 1.7, (t) => {
      const i = t < 0.26 ? 0 : t < 0.52 ? 1 : 2, from = [0, 0.26, 0.52][i], long = [0.24, 0.24, 1.1][i], k = Math.min(1, (t - from) / long);
      const p = tone([1175, 1397, 1760][i] * (1 + 0.006 * Math.sin(TAU * 5.5 * t) * k) - 60 * Math.exp(-(t - from) * 40));
      air += (noise() - air) * 0.5;
      return (Math.sin(p) * 0.7 + 0.12 * Math.sin(2 * p) + air * 0.12) * Math.min(1, (t - from) * 60) * (1 - k ** 3) * 0.4;
    });
  },
  // Stone that has not moved for a thousand years gets up: a long grind that catches twice, then grit falling.
  stoneRise: (ctx) => {
    let low = 0, grit = 0;
    return synth(ctx, 2.6, (t, k) => {
      const haul = Math.sin(Math.PI * Math.min(1, k * 1.35)) ** 0.8 * (0.55 + 0.45 * Math.sin(TAU * (2.1 + 1.6 * k) * t) ** 2), stick = 0.5 + 0.5 * Math.sign(Math.sin(TAU * (34 + 22 * k) * t));
      low += (noise() * stick - low) * 0.07;
      grit += (noise() - grit) * 0.6;
      return low * 3.4 * haul + (noise() > 0.985 ? grit * 0.8 : 0) * k * (1 - k) * 3 + 0.28 * Math.sin(TAU * 46 * t) * haul;
    });
  },
  // A head of stone, talking: grit dragged through a throat as wide as a well, in five slow words.
  stoneVoice: (ctx) => {
    const throat = makePhaseAccumulator(ctx.sampleRate);
    let low = 0, mouth = 0;
    return synth(ctx, 2.3, (t, k) => {
      const word = Math.max(0, Math.sin(Math.PI * ((t * 2.15) % 1))) ** 0.7 * Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 0.4, i = Math.floor(t * 2.15);
      const p = throat(58 + 7 * Math.sin(i * 2.4) - 8 * k), buzz = ((p / TAU) % 1) * 2 - 1;
      low += (buzz + noise() * 0.5 - low) * (0.05 + 0.05 * Math.sin(i * 1.7 + 1) * word);
      mouth += (low - mouth) * 0.2;
      return (mouth * 2.2 + 0.35 * Math.sin(p)) * word * 0.8;
    });
  },
  // Fast asleep: air drawn over stone and let go again, once a breath.
  stoneSnore: (ctx) => {
    const rattle = makePhaseAccumulator(ctx.sampleRate);
    let low = 0, air = 0;
    return synth(ctx, 3.4, (t, k) => {
      const swell = Math.sin(Math.PI * k) ** 1.3, p = rattle(27 + 5 * swell), flap = 0.55 + 0.45 * Math.max(0, Math.sin(p));
      air += (noise() - air) * (0.02 + 0.09 * swell);
      low += (air - low) * 0.35;
      return (low * 2.6 * flap + 0.12 * Math.sin(p * 2)) * swell * 0.8;
    });
  },
  stoneLaugh: (ctx) => {
    const throat = makePhaseAccumulator(ctx.sampleRate);
    let low = 0;
    return synth(ctx, 2.2, (t, k) => {
      const beat = (t * 4.4) % 1, ha = Math.exp(-beat * 3.2) * Math.min(1, beat * 18) * (1 - k * 0.55), p = throat(92 - 26 * k + 22 * (1 - beat));
      low += (((p / TAU) % 1) * 2 - 1 + noise() * 0.7 * Math.exp(-beat * 6) - low) * 0.11;
      return (low * 1.9 + 0.3 * Math.sin(p)) * ha * Math.min(1, (1 - k) * 6);
    });
  },
} satisfies Voices;
