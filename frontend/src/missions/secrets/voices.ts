import { noise, synth } from '../../audio/synth.ts';
import { TAU } from '../../utils/maths.ts';
import { makePhaseAccumulator } from '../../audio/phase.js';
import type { Voices } from '../types.ts';

/** The statues' secrets' voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // A firework (render/Feast.tsx) on its way up: a thin whistle that rises and dies.
  fireworkUp: (ctx) => {
    const p = makePhaseAccumulator(ctx.sampleRate);
    let hiss = 0;
    return synth(ctx, 1.9, (t, k) => {
      const f = 900 + 1500 * k ** 0.6 + 60 * Math.sin(TAU * 17 * t);
      hiss += (noise() - hiss) * 0.4;
      return (Math.sin(p(f)) * 0.16 * k + (noise() - hiss) * 0.3 * (1 - k)) * Math.min(1, t * 14) * Math.min(1, (1.9 - t) * 5) * 0.5;
    });
  },
  // It bursts: a blow that one feels, and the sky giving it back.
  fireworkBurst: (ctx) => {
    const p = makePhaseAccumulator(ctx.sampleRate);
    let low = 0, far = 0;
    return synth(ctx, 2.6, (t) => {
      const n = noise();
      low += (n - low) * (0.05 + 0.5 * Math.exp(-t * 26)); far += (n - far) * 0.018;
      const thump = Math.sin(p(38 + 90 * Math.exp(-t * 22))) * Math.exp(-t * 7), crack = low * Math.exp(-t * 11) * 1.5, roll = far * 5 * Math.exp(-t * 1.9) * (0.7 + 0.3 * Math.sin(TAU * 3.1 * t + 1)) * Math.min(1, t * 7);
      return Math.tanh((thump * 1.25 + crack + roll * 0.55) * 1.4) * 0.9 * Math.min(1, (2.6 - t) * 2);
    });
  },
  // And one of them goes out in crackles, each a grain of its own.
  fireworkCrackle: (ctx) => {
    let left = 0, k0 = 0;
    return synth(ctx, 1.8, (t, k) => {
      if (Math.random() < (90 * Math.sin(Math.PI * k) ** 0.7) / ctx.sampleRate) { left = 1; k0 = 0.3 + 0.7 * Math.random(); }
      left *= 0.994;
      return noise() * left * k0 * 0.8;
    });
  },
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
  // Something very large, a long way up, singing to nobody: a slow rise, a break, and a long fall, with its own echo under it.
  whaleSong: (ctx) => {
    const low = makePhaseAccumulator(ctx.sampleRate), high = makePhaseAccumulator(ctx.sampleRate);
    const back = new Float32Array(Math.floor(ctx.sampleRate * 0.43));
    let i = 0, soft = 0;
    return synth(ctx, 6.4, (t) => {
      const up = Math.min(1, t / 1.7), fall = Math.min(1, Math.max(0, (t - 1.9) / 2.3)), gate = t < 1.8 ? Math.sin(Math.PI * Math.min(1, t / 1.8)) ** 0.8 : Math.sin(Math.PI * Math.min(1, (t - 1.8) / 2.6)) ** 0.7 * (t < 4.4 ? 1 : 0);
      const f = t < 1.8 ? 96 + 118 * up * up : 262 - 150 * fall ** 0.7 + 7 * Math.sin(TAU * 4.6 * t) * fall;
      const p = low(f), q = high(f * 2.01), dry = (Math.sin(p) + 0.34 * Math.sin(q) + 0.12 * Math.sin(3 * p)) * gate;
      const wet = dry + back[i] * 0.62;
      soft += (wet - soft) * 0.16; back[i] = soft; i = (i + 1) % back.length;
      return (dry * 0.45 + soft * 0.5) * 0.6 * Math.min(1, (6.4 - t) * 1.2);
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
  // A lion of stone, low in its chest, and then not.
  lionGrowl: (ctx) => {
    const throat = makePhaseAccumulator(ctx.sampleRate);
    let low = 0, mouth = 0;
    return synth(ctx, 1.5, (t, k) => {
      const swell = Math.sin(Math.PI * Math.min(1, k * 1.08)) ** 0.7, p = throat(62 + 26 * Math.sin(Math.PI * k) + 6 * Math.sin(TAU * 21 * t)), buzz = ((p / TAU) % 1) * 2 - 1;
      low += (buzz * (0.6 + 0.4 * Math.sin(TAU * 27 * t)) + noise() * 0.8 - low) * (0.06 + 0.09 * swell);
      mouth += (low - mouth) * 0.3;
      return (mouth * 2.4 + 0.25 * Math.sin(p)) * swell * 0.85;
    });
  },
  lionPurr: (ctx) => {
    let low = 0;
    return synth(ctx, 2.6, (t, k) => {
      const beat = Math.max(0, Math.sin(TAU * 23 * t)) ** 3, swell = 0.65 + 0.35 * Math.sin(TAU * 0.8 * t);
      low += (noise() * beat - low) * 0.1;
      return (low * 3 + 0.3 * Math.sin(TAU * 46 * t) * beat) * swell * Math.min(1, k * 8) * Math.min(1, (1 - k) * 4);
    });
  },
  // Leaves, all at once, with nobody near them.
  leafSigh: (ctx) => {
    let hi = 0, lo = 0;
    return synth(ctx, 1.1, (t, k) => {
      const n = noise(); hi += (n - hi) * 0.5; lo += (n - lo) * 0.12;
      return (hi - lo) * (0.5 + 0.5 * Math.sin(TAU * 7 * t + 3 * Math.sin(TAU * 1.7 * t)) ** 2) * Math.sin(Math.PI * k) ** 1.5 * 0.42;
    });
  },
  // Something very large and very old, pleased.
  spiritHum: (ctx) => synth(ctx, 2.8, (t, k) => {
    const v = 1 + 0.004 * Math.sin(TAU * 4.6 * t), open = Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.8;
    return [[98, 0.5], [147, 0.3], [196, 0.2], [294, 0.1 * k]].reduce((sum, [f, a]) => sum + a * Math.sin(TAU * f * v * t), 0) * open * 0.6;
  }),
  // A breath drawn in through a nose the size of a door, catching on the way.
  skullSniff: (ctx) => {
    let air = 0;
    return synth(ctx, 0.95, (t, k) => {
      const catches = 0.45 + 0.55 * Math.abs(Math.sin(TAU * (2 + 2.6 * k) * t));
      air += (noise() - air) * (0.05 + 0.3 * k);
      return air * k ** 1.2 * catches * Math.min(1, (1 - k) * 12) * 1.5;
    });
  },
  // And out again.
  skullSneeze: (ctx) => {
    const throat = makePhaseAccumulator(ctx.sampleRate);
    let low = 0;
    return synth(ctx, 1.9, (t, k) => {
      const hit = Math.exp(-t * 3.4) * Math.min(1, t * 90), p = throat(150 * Math.exp(-t * 3) + 44), n = noise();
      low += (n - low) * (0.5 * Math.exp(-t * 4) + 0.03);
      return (low * 1.5 + 0.55 * Math.sin(p) + 0.18 * n * Math.exp(-t * 9)) * hit * (1 - k * 0.3) * 1.1;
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

/** A star that falls, one that is taken, and a rainbow's own scale: heard wherever they are, so made once one is in sight. */
export const STAR_VOICES = {
  // A star on its way down: air torn along a long line, falling in pitch, bells caught in it.
  starFall: (ctx) => {
    const bell = [1, 1.5, 2.02, 2.76].map(() => makePhaseAccumulator(ctx.sampleRate));
    let low = 0, band = 0;
    return synth(ctx, 3.1, (t, k) => {
      const swell = Math.min(1, t / 1.9) ** 2 * Math.min(1, (3.1 - t) * 3), f = 0.05 + 0.3 * (1 - k) ** 1.4;
      low += (noise() - low) * f; band += (low - band) * f * 0.6;
      const ring = bell.reduce((sum, p, i) => sum + Math.sin(p((2350 - 1250 * k) * [1, 1.5, 2.02, 2.76][i]!)) / (i + 1.6), 0);
      return ((low - band) * 2.6 + ring * 0.11 * (0.7 + 0.3 * Math.sin(TAU * 11 * t))) * swell * 0.8;
    });
  },
  // And taken up in the hand: five small bells run upward, the last left ringing.
  starTaken: (ctx) => {
    const NOTES = [1047, 1319, 1568, 2093, 2637], tones = NOTES.map(() => makePhaseAccumulator(ctx.sampleRate)), over = NOTES.map(() => makePhaseAccumulator(ctx.sampleRate));
    return synth(ctx, 2.2, (t) => NOTES.reduce((sum, f, i) => {
      const u = t - i * 0.085;
      return u < 0 ? sum : sum + (Math.sin(tones[i]!(f)) + 0.3 * Math.sin(over[i]!(f * 2.76)) * Math.exp(-u * 9)) * Math.exp(-u * (i === 4 ? 2.4 : 6)) * Math.min(1, u * 400) * 0.2;
    }, 0));
  },
  // One colour of a rainbow under whoever rides it: a glass bowl struck and left to ring, a breath of air in it.
  bowNote: (ctx) => {
    const tones = [1, 2.003, 3.01, 5.43].map(() => makePhaseAccumulator(ctx.sampleRate));
    let air = 0;
    return synth(ctx, 2.4, (t) => {
      air += (noise() - air) * 0.2;
      return ([1, 2.003, 3.01, 5.43].reduce((sum, r, i) => sum + Math.sin(tones[i]!(392 * r)) * Math.exp(-t * (1.5 + i * 1.6)) / (i * 1.5 + 1), 0) * 0.42 + air * 0.3 * Math.exp(-t * 7)) * Math.min(1, t * 90) * 0.7;
    });
  },
} satisfies Voices;
