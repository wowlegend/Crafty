// voices.ts: what a drop sounds like: a wisp breathed in, and a rare thing come down. What each strikes the ground with is strikes.ts.
import { noise, synth } from '../audio/synth.ts';
import { TAU } from '../utils/maths.ts';

/** Let go at its end, so it does not click. */
const made = (ctx: BaseAudioContext, seconds: number, at: (t: number) => number, peak: number) => synth(ctx, seconds, (t) => at(t) * Math.min(1, (seconds - t) * 40), peak);
/** A glass bell struck with a finger: `hz` and its own high partials, the higher the sooner gone. */
const bell = (t: number, hz: number, dies: number) => (t < 0 ? 0 : Math.min(1, t * 260) * (Math.sin(TAU * hz * t) * Math.exp(-t * dies) + 0.3 * Math.sin(TAU * hz * 2.003 * t) * Math.exp(-t * dies * 1.6) + 0.14 * Math.sin(TAU * hz * 4.18 * t) * Math.exp(-t * dies * 3.4)));

export const DROP_VOICES = {
  // A soft bell with a breath in front of it. Each of a run is played a step higher (SoundManager.tsx playWisp).
  wisp: (ctx: BaseAudioContext) => {
    let air = 0;
    return made(ctx, 0.62, (t) => {
      air += (noise() - air) * 0.32;
      return bell(t - 0.012, 587.33, 7.5) * 0.5 + bell(t - 0.02, 880, 10) * 0.16 + air * Math.min(1, t * 60) * Math.exp(-t * 17) * 0.24;
    }, 0.5);
  },
  // The light that was in one who fell: a breath let go, and two notes up out of it.
  freed: (ctx: BaseAudioContext) => {
    let air = 0;
    return made(ctx, 1.3, (t) => {
      air += (noise() - air) * 0.07;
      const sigh = Math.sin(Math.PI * Math.min(1, t / 0.7)) ** 2 * (t < 0.7 ? 1 : 0);
      return air * sigh * 1.1 + bell(t - 0.16, 440, 3.2) * 0.3 + bell(t - 0.42, 659.26, 3) * 0.34 + bell(t - 0.44, 1318.5, 5) * 0.08;
    }, 0.42);
  },
  // And the last fire as it takes it in: it draws breath, and a low chord that was missing a note has it.
  lightHome: (ctx: BaseAudioContext) => {
    let air = 0;
    return made(ctx, 1.6, (t) => {
      air += (noise() - air) * 0.05;
      return air * Math.min(1, t * 9) * Math.exp(-t * 3.4) * 1.5 + bell(t - 0.03, 220, 2.4) * 0.34 + bell(t - 0.05, 329.63, 2.5) * 0.3 + bell(t - 0.09, 554.37, 2.7) * 0.26 + bell(t - 0.14, 880, 3.4) * 0.12;
    }, 0.5);
  },
  // Three swallows out of a narrow neck, each a little higher as the bottle empties, a breath, and what it gives going down warm.
  drink: (ctx: BaseAudioContext) => {
    let air = 0, turn = 0;
    return made(ctx, 1.25, (t) => {
      const n = Math.min(2, Math.floor(t / 0.19)), u = t - n * 0.19, rate = ctx.sampleRate;
      const hz = u < 0.13 ? 150 + 26 * n + 300 * (u / 0.13) ** 2 : 0;
      turn += (TAU * hz) / rate;
      const gulp = t < 0.57 && u < 0.13 ? Math.sin(Math.PI * (u / 0.13)) ** 1.5 * (Math.sin(turn) + 0.35 * Math.sin(turn * 2.02)) : 0;
      air += ((Math.random() * 2 - 1) - air) * 0.12;
      const slosh = t < 0.6 ? 0.25 * Math.sin(Math.PI * Math.min(1, t / 0.6)) : 0;
      const at = t - 0.66, breath = at > 0 ? 0.55 * Math.sin(Math.PI * Math.min(1, at / 0.4)) ** 2 * (at < 0.4 ? 1 : 0) : 0;
      return gulp * 0.55 + air * (slosh + breath) * 0.75 + bell(t - 0.6, 329.63, 4.6) * 0.2 + bell(t - 0.68, 493.88, 4.8) * 0.15 + bell(t - 0.77, 659.26, 5) * 0.11;
    }, 0.32);
  },
  // Four bells up an open chord over a hum that swells and goes: heard across a field, and never mistaken for a coin.
  rareDrop: (ctx: BaseAudioContext) => made(ctx, 2.1, (t) => {
    const hum = Math.min(1, t * 7) * Math.exp(-t * 2.4) * (Math.sin(TAU * 146.83 * t) * 0.5 + Math.sin(TAU * 220.4 * t) * 0.34 + Math.sin(TAU * 293.2 * t) * 0.2);
    return hum * 0.55 + bell(t, 587.33, 3) * 0.42 + bell(t - 0.075, 880, 2.8) * 0.36 + bell(t - 0.15, 1174.66, 2.6) * 0.3 + bell(t - 0.235, 1480, 2.4) * 0.26;
  }, 0.72),
  // A small fat snore: in through the nose, rough, and out through the teeth, thin.
  chestSnore: (ctx: BaseAudioContext) => {
    let low = 0, high = 0, turn = 0;
    return made(ctx, 2.5, (t) => {
      const inn = t < 1.05 ? Math.sin(Math.PI * (t / 1.05)) ** 0.8 : 0, u = t - 1.35, out = u > 0 && u < 1.05 ? Math.sin(Math.PI * (u / 1.05)) : 0, n = noise();
      turn += (TAU * (31 + 7 * inn)) / ctx.sampleRate;
      low += (n - low) * 0.09; high += (n - high) * 0.5;
      return low * inn * (0.55 + 0.45 * Math.sign(Math.sin(turn))) * 2.4 + (n - high) * out * 0.16 + Math.sin(TAU * (760 - 260 * u) * t) * out ** 2 * 0.05;
    }, 0.5);
  },
  // Two boards thrown together over a growl: it is awake.
  chestSnap: (ctx: BaseAudioContext) => {
    let turn = 0;
    return made(ctx, 0.95, (t) => {
      const clap = (at: number) => { const u = t - at; return u < 0 ? 0 : noise() * Math.exp(-u * 95) + Math.sin(TAU * 185 * u) * Math.exp(-u * 26) + 0.5 * Math.sin(TAU * 410 * u) * Math.exp(-u * 48); };
      const u = Math.max(0, t - 0.1), growl = Math.min(1, u * 14) * Math.exp(-u * 3.6);
      turn += (TAU * (92 - 34 * u + 9 * Math.sin(TAU * 27 * t))) / ctx.sampleRate;
      return clap(0) * 0.8 + clap(0.2) + (2 * ((turn / TAU) % 1) - 1) * growl * 0.55 + noise() * growl * 0.16;
    }, 0.85);
  },
};
