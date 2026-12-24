// voices.ts: the lords' own sounds, synth, made when the night's chunk has a quiet moment (night/night.ts): one comes up out of the dark, laughs
// over whom it beat, falls; and what a child must hear to know what it is doing: the ground under them, a mirror, a lamp going out, a
// spell snatched, a mouthful of fire.
import { synth, lowpass } from '../voices.ts';
import { sawFromPhase as saw } from '../../audio/phase.ts';

const TAU = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;
type Maker = (ctx: BaseAudioContext) => AudioBuffer | null;

export const LORD_VOICES = {
  // It comes: two great drums, and over them a low choir that opens a minor second into a fifth.
  lordRises: (ctx) => {
    const mouth = lowpass(ctx.sampleRate), skin = lowpass(ctx.sampleRate);
    return synth(ctx, 4.2, (t, k) => {
      const env = Math.min(1, t * 1.1) * (k > 0.7 ? (1 - k) / 0.3 : 1), open = 220 + 900 * Math.sin(Math.PI * Math.min(1, k * 1.25));
      const bend = 1 - 0.056 * Math.exp(-t * 1.5), sing = (f: number, d: number) => saw(f * bend * t + 0.004 * Math.sin(TAU * (4.6 + d) * t));
      const choir = mouth(sing(73.4, 0) + sing(73.9, 0.7) + sing(110, 0.3) * 0.8 + sing(146.8, 1.1) * 0.55 + sing(36.7, 0) * 0.8, open);
      const hit = (at: number) => { const x = t - at; return x < 0 ? 0 : Math.sin(TAU * (41 * x + 3.2 * (1 - Math.exp(-x * 15)))) * Math.exp(-x * 4.2) + skin(noise(), 500) * Math.exp(-x * 45); };
      return Math.tanh(choir * 0.42 * env + (hit(0) + hit(0.62) * 0.75 + hit(2.1) * 0.9) * 0.62) * 0.7;
    });
  },
  // Over whoever it beat: three falling breaths of a throat as wide as a door.
  lordLaughs: (ctx) => {
    const throat = lowpass(ctx.sampleRate), air = lowpass(ctx.sampleRate);
    return synth(ctx, 1.9, (t, k, turn) => {
      const beat = t % 0.42, n = Math.floor(t / 0.42), env = Math.min(1, beat * 22) * Math.exp(-beat * 7) * (n < 4 ? 1 - n * 0.17 : 0);
      const ph = turn(92 - 9 * n - 60 * beat);
      return Math.tanh((throat(saw(ph / TAU) + saw(ph / TAU * 0.5) * 0.7, 520 + 900 * env) * 1.4 + air(noise(), 1500) * 0.4) * env) * 0.6 * (1 - k * 0.3);
    });
  },
  // It falls: the great weight, and light let go out of it, rising.
  lordFalls: (ctx) => {
    const dust = lowpass(ctx.sampleRate);
    return synth(ctx, 3.2, (t, k) => {
      const weight = Math.sin(TAU * (38 * t + 2.6 * (1 - Math.exp(-t * 14)))) * Math.exp(-t * 3.4), rubble = dust(noise(), 700 * Math.exp(-t * 1.6) + 90) * Math.exp(-t * 2.2);
      const up = [392, 523.3, 659.3, 784].reduce((s, f, i) => s + (t > 0.35 + i * 0.17 ? Math.sin(TAU * f * t) * Math.exp(-(t - 0.35 - i * 0.17) * 1.5) : 0), 0);
      return (weight * 0.8 + rubble * 0.7 + up * 0.13) * Math.min(1, (1 - k) * 8);
    });
  },
  // The ground moving under somebody: grit over a growl.
  underground: (ctx) => {
    const a = lowpass(ctx.sampleRate), b = lowpass(ctx.sampleRate);
    return synth(ctx, 1.7, (t, k) => {
      const env = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (0.7 + 0.3 * Math.sin(TAU * 13 * t));
      return Math.tanh(b(a(noise(), 260), 300) * 5 + (Math.random() < 0.012 ? noise() : 0) + Math.sin(TAU * 34 * t) * 0.5) * env * 0.6;
    });
  },
  // A dark lamp going out: a breath in, and a small bell that sinks.
  lampOut: (ctx) => {
    const air = lowpass(ctx.sampleRate);
    return synth(ctx, 1.4, (t) => {
      const x = Math.max(0, t - 0.16), f = 880 * Math.exp(-x * 0.35);
      return air(noise(), 900 + 3000 * t) * Math.exp(-Math.abs(t - 0.12) * 16) * 0.8 + (t > 0.16 ? (Math.sin(TAU * f * x) + Math.sin(TAU * f * 2.76 * x) * 0.4) * Math.exp(-x * 4) * 0.35 : 0);
    });
  },
  // A spell snatched, or won back (the same, higher): a string plucked backwards.
  snatch: (ctx) => synth(ctx, 0.8, (t, k, turn) => {
    const ph = turn(330 + 900 * k * k), env = k < 0.8 ? (k / 0.8) ** 2 : ((1 - k) / 0.2) ** 2;
    return (Math.sin(ph) * 0.6 + Math.sin(ph * 1.5) * 0.35 + noise() * 0.12) * env * 0.55 + (t < 0.03 ? noise() * 0.2 : 0);
  }),
  // A mouthful of the Hearth.
  gulp: (ctx) => {
    const wet = lowpass(ctx.sampleRate);
    return synth(ctx, 0.9, (t, _k, turn) => {
      const x = t % 0.4, two = t > 0.4 ? 0.7 : 1, ph = turn(150 - 190 * x);
      return (Math.sin(ph) * Math.exp(-x * 11) * 0.9 + wet(noise(), 1100 * Math.exp(-x * 5) + 80) * Math.exp(-x * 9) * 0.9) * two * Math.min(1, x * 60);
    });
  },
  // Its mirror takes a spell, or a gift of its glass throws one: a glass struck, and its edge still singing.
  mirrorSings: (ctx) => synth(ctx, 1.1, (t) => {
    const f = 1318;
    return [1, 2.32, 3.9, 5.1].reduce((s, r, i) => s + Math.sin(TAU * f * r * t + Math.sin(TAU * 5 * t) * 0.3) * Math.exp(-t * (4 + i * 3)) / (i + 1), 0) * 0.4 * Math.min(1, t * 400);
  }),
} satisfies Record<string, Maker>;
