import { bell } from '../missions/voices.ts';
import { noise, synth } from '../audio/synth.ts';
import { TAU } from '../utils/maths.ts';

/** The ship's own voices, `(ctx: BaseAudioContext) => AudioBuffer`, by name. Her creak and the water's splash are recorded ones. */
export const VOICES = {
  // The bow gun: a crack, then the weight of it, rolling away over the water.
  shipGun: (ctx: BaseAudioContext) => {
    let lp = 0, roll = 0;
    return synth(ctx, 2.2, (t, k) => {
      const n = noise();
      lp += (n - lp) * (0.08 + 0.5 * Math.exp(-t * 18));
      roll += (n - roll) * 0.018;
      return (lp * 2.6 * Math.exp(-t * 7) + 0.9 * Math.sin(TAU * (34 + 60 * Math.exp(-t * 12)) * t) * Math.exp(-t * 5.5) + roll * 5 * Math.exp(-t * 1.7)) * (1 - k) * 0.9;
    });
  },
  // A gust taken: the sails crack full, and the wind goes by.
  shipGust: (ctx: BaseAudioContext) => {
    let lp = 0, hp = 0;
    return synth(ctx, 1.7, (t, k) => {
      const n = noise();
      lp += (n - lp) * (0.06 + 0.22 * Math.sin(Math.PI * Math.min(1, k * 1.4)));
      hp = lp - hp * 0.2;
      const crack = t < 0.09 ? n * (1 - t / 0.09) * 0.8 : 0;
      return (crack + hp * 1.7 * Math.sin(Math.PI * Math.min(1, k * 1.15))) * 0.7;
    });
  },
  // Her keel or her side against the ground: timber, low.
  shipBump: (ctx: BaseAudioContext) => {
    let lp = 0;
    return synth(ctx, 0.8, (t, k) => { lp += (noise() - lp) * 0.06; return (lp * 3 * Math.exp(-t * 6) + 0.6 * Math.sin(TAU * (70 - 22 * k) * t) * Math.exp(-t * 9)) * (1 - k); });
  },
  // A ship going down: her timbers give, one after another, each lower than the last, and the sea closes over her and bubbles.
  shipSinks: (ctx: BaseAudioContext) => {
    let lp = 0, groan = 0;
    const cracks = Array.from({ length: 9 }, (_, i) => 0.15 + i * 0.42 + 0.2 * Math.random());
    return synth(ctx, 6.2, (t, k) => {
      const n = noise(), f = 92 - 44 * k + 7 * Math.sin(TAU * 0.7 * t) + 3 * Math.sin(TAU * 2.3 * t);
      groan += (TAU * f) / ctx.sampleRate;
      lp += (n - lp) * (0.02 + 0.05 * k);
      let crack = 0;
      for (const at of cracks) if (t > at && t < at + 0.16) crack += n * Math.exp(-(t - at) * 42) * (1 - 0.6 * k);
      const teeth = Math.max(0, Math.sin(groan)) ** 3 * (0.6 + 0.4 * Math.sin(TAU * 11 * t)) * Math.sin(Math.PI * Math.min(1, k * 1.5)) * 0.5;
      const bubble = k > 0.45 ? Math.sin(TAU * (190 + 130 * Math.sin(TAU * 3.1 * t) + 90 * Math.sin(TAU * 7.7 * t)) * t) * Math.max(0, Math.sin(TAU * 4.6 * t)) * 0.16 * Math.sin(Math.PI * (k - 0.45) / 0.55) : 0;
      return (crack * 0.9 + teeth + lp * 3.4 * Math.sin(Math.PI * Math.min(1, k * 1.1)) + bubble) * (1 - k) ** 0.5 * 0.85;
    });
  },
  // The ship's bell, two strokes: someone has the wheel.
  shipBell: (ctx: BaseAudioContext) => synth(ctx, 1.9, (t, k) => (bell(1318, t, 3.4) * 0.26 + (t > 0.24 ? bell(1318, t - 0.24, 2.6) * 0.32 : 0)) * (1 - k)),
  // A conch blown from a beach: a breath, then a low note that climbs a fifth and holds.
  shipHorn: (ctx: BaseAudioContext) => {
    let phase = 0, lp = 0;
    return synth(ctx, 2.3, (t, k) => {
      const up = Math.min(1, Math.max(0, (t - 0.55) / 0.18)), f = 164 * (1 + 0.5 * up * up * (3 - 2 * up)) * (1 + 0.006 * Math.sin(TAU * 5.2 * t) * Math.min(1, t));
      phase += (TAU * f) / ctx.sampleRate;
      lp += (noise() - lp) * 0.12;
      const breath = Math.min(1, t * 9) * Math.min(1, (1 - k) * 5);
      return (Math.sin(phase) + 0.55 * Math.sin(2 * phase + 0.4) + 0.3 * Math.sin(3 * phase) + 0.14 * Math.sin(5 * phase) + lp * 0.7) * 0.4 * breath * (0.8 + 0.2 * up);
    });
  },
};
