import { bell } from '../voices.ts';
import { noise, synth } from '../../audio/synth.ts';
import type { Voices } from '../types.ts';
import { TAU, smooth } from '../../utils/maths.ts';

/** A wet, hollow voice singing `notes` ([semitones over 220, seconds from the start, how long]), through a mouth that opens and shuts. */
function ghostly(ctx: BaseAudioContext, seconds: number, notes: readonly (readonly [number, number, number])[], sag = 0) {
  let ph = 0, ph2 = 0, lp = 0, f = 0;
  return synth(ctx, seconds, (t, k) => {
    let loud = 0, want = f;
    for (const [n, at, long] of notes) {
      if (t < at || t > at + long) continue;
      want = 220 * 2 ** (n / 12);
      loud = Math.min(1, (t - at) / 0.18) * Math.min(1, (at + long - t) / 0.3);
    }
    if (!f) f = want;
    f += (want - f) * 0.0009; // it slides from note to note, as a bad singer does
    const g = f * (1 - sag * k) * (1 + 0.017 * Math.sin(TAU * 5.6 * t));
    ph += (TAU * g) / ctx.sampleRate; ph2 += (TAU * g * 1.507) / ctx.sampleRate;
    lp += (noise() - lp) * 0.09;
    const mouth = 0.55 + 0.45 * Math.sin(TAU * 1.3 * t + 1);
    return (Math.sin(ph) + 0.5 * mouth * Math.sin(2 * ph) + 0.3 * mouth * Math.sin(3 * ph + 0.5) + 0.16 * Math.sin(ph2) + lp * 0.7) * 0.36 * loud;
  });
}

/** The Three Maps' voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
  // The Soggy Duchess: her howl when she sees you, the tune she hums on her rounds, a yelp at a blow, and the song she goes down with.
  ghostHowl: (ctx) => ghostly(ctx, 3.2, [[-5, 0, 0.9], [7, 0.8, 1.5], [2, 2.2, 0.9]]),
  ghostSong: (ctx) => ghostly(ctx, 4.6, [[0, 0, 0.8], [3, 0.8, 0.5], [7, 1.3, 1], [5, 2.3, 0.6], [3, 2.9, 0.5], [0, 3.4, 1.1]]),
  ghostHurt: (ctx) => ghostly(ctx, 0.9, [[12, 0, 0.25], [5, 0.22, 0.6]], 0.3),
  ghostSink: (ctx) => ghostly(ctx, 7.4, [[7, 0, 1], [10, 1, 0.8], [12, 1.8, 1.6], [7, 3.3, 1.1], [3, 4.3, 1], [0, 5.2, 2]], 0.45),
  // A shot coming down: a whistle that falls.
  shotFall: (ctx) => {
    let ph = 0;
    return synth(ctx, 1.8, (t, k) => { ph += (TAU * (1500 - 1050 * k * k)) / ctx.sampleRate; return (Math.sin(ph) + noise() * 0.12) * 0.3 * smooth(k * 4) * (0.35 + 0.65 * k); });
  },
  fuse: (ctx) => {
    let hp = 0, last = 0;
    return synth(ctx, 1.5, (t, k) => { const n = noise(); hp = n - last; last = n; return hp * (0.22 + 0.3 * k + (Math.random() < 0.004 ? 1 : 0)); });
  },
  kegBoom: (ctx) => {
    let lp = 0, roll = 0;
    return synth(ctx, 3.4, (t, k) => {
      const n = noise();
      lp += (n - lp) * (0.05 + 0.5 * Math.exp(-t * 12)); roll += (n - roll) * 0.012;
      const planks = t > 0.35 && Math.random() < 0.0016 * (1 - k) ? n * 1.4 : 0;
      return (lp * 3 * Math.exp(-t * 4) + 1.2 * Math.sin(TAU * (26 + 70 * Math.exp(-t * 9)) * t) * Math.exp(-t * 3) + roll * 7 * Math.exp(-t * 1.1) + planks) * (1 - k);
    });
  },
  // An eye catches: a breath of fire, and a low bell.
  eyeLit: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.6, (t, k) => { lp += (noise() - lp) * (0.03 + 0.2 * smooth(t * 3) * (1 - k)); return (lp * 2.4 * smooth(t * 5) * (1 - k) + bell(147, t, 1.3) * 0.5) * (1 - k); });
  },
  mapPiece: (ctx) => synth(ctx, 1.9, (t, k) => {
    let v = noise() * 0.16 * Math.exp(-t * 7) * Math.abs(Math.sin(TAU * 14 * t));
    [587.3, 740, 880, 1174.7].forEach((f, i) => { const s = t - i * 0.09; if (s > 0) v += bell(f, s, 3) * 0.24; });
    return v * (1 - k);
  }),
  // Old paper, unrolled.
  parchment: (ctx) => {
    let lp = 0, last = 0;
    return synth(ctx, 0.8, (t, k) => { const n = noise(); lp += (n - lp) * 0.35; const hp = lp - last; last = lp; return hp * 1.6 * Math.abs(Math.sin(TAU * (3 + 6 * k) * t)) ** 3 * (1 - k); });
  },
  fogBreath: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.6, (t, k) => { lp += (noise() - lp) * (0.012 + 0.03 * Math.sin(Math.PI * k)); return (lp * 5 + 0.12 * Math.sin(TAU * 98 * t)) * Math.sin(Math.PI * k) ** 1.4; });
  },
  // The captain clears his throat: three words of nothing in a barrel of a voice.
  captainHm: (ctx) => {
    let ph = 0;
    return synth(ctx, 1.15, (t) => {
      const u = (t % 0.38) / 0.38, w = Math.floor(t / 0.38);
      ph += (TAU * ([104, 122, 92][w] ?? 92) * (1 + 0.12 * Math.sin(Math.PI * u) + 0.02 * Math.sin(TAU * 27 * t))) / ctx.sampleRate;
      const mouth = 0.4 + 0.6 * Math.sin(Math.PI * u);
      let v = 0;
      for (let n = 1; n < 9; n++) v += Math.sin(n * ph) * Math.exp(-(((n * 110 - 420 - 380 * mouth) / 340) ** 2)) + Math.sin(n * ph) * 0.35 / n;
      return v * 0.4 * Math.sin(Math.PI * u) ** 0.6 + noise() * 0.03 * mouth;
    });
  },
  whistle: (ctx) => {
    let ph = 0;
    return synth(ctx, 0.95, (t) => {
      const f = t < 0.32 ? 1500 + 1300 * smooth(t / 0.3) : t < 0.42 ? 0 : 2500 - 1000 * smooth((t - 0.42) / 0.45);
      ph += (TAU * f) / ctx.sampleRate;
      return f ? (Math.sin(ph) + noise() * 0.07) * 0.5 * Math.min(1, t * 40, Math.abs(t - 0.32) * 40, (0.95 - t) * 12) : 0;
    });
  },
} satisfies Voices;
