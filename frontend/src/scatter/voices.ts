// voices.ts: what a step sounds like that something comes up in (steps.ts), soft beside the footfall itself. Those with a note of their own go up
// and down a scale as one runs, so that whoever has crystals underfoot plays a tune with their feet.
import { lowpass, noise, synth } from '../audio/synth.ts';
import type { Step } from '../game/looks.ts';

const TAU = 2 * Math.PI;
/** Partials of a struck thing, [times the note, share, how fast it dies]. */
const struck = (f: number, seconds: number, partials: readonly (readonly [of: number, share: number, dies: number])[], peak: number, tick = 0) => (ctx: BaseAudioContext) => synth(ctx, seconds, (t, k) => {
  let v = tick * noise() * Math.exp(-t * 500);
  for (const [of, share, dies] of partials) v += share * Math.sin(TAU * f * of * t) * Math.exp(-t * dies);
  return v * Math.min(1, t * 700) * Math.min(1, (1 - k) * 12) * peak;
}, peak);

const MADE = {
  flowers: struck(523.25, 0.5, [[1, 0.75, 11], [3.01, 0.22, 26], [5.4, 0.08, 45]], 0.17, 0.1), // a thumb piano's
  frost: struck(1174.66, 0.7, [[1, 0.6, 9], [2.76, 0.4, 12], [5.4, 0.25, 18]], 0.1, 0.9),
  crystals: struck(659.25, 1.1, [[1, 0.6, 4.2], [2.0, 0.3, 5.5], [2.76, 0.28, 7], [5.4, 0.12, 12]], 0.14, 0.3),
  stars: struck(1567.98, 1.2, [[1, 0.6, 5], [2.0, 0.22, 7], [3.01, 0.16, 11], [4.2, 0.08, 16]], 0.09, 0.15), // a music box's
  webs: struck(392, 0.45, [[1, 0.6, 13], [2, 0.45, 16], [3, 0.3, 20], [4, 0.2, 26]], 0.12, 0.2), // a string
  wisps: (ctx: BaseAudioContext) => synth(ctx, 0.8, (t, k) => (Math.sin(TAU * 392 * t + Math.sin(TAU * 5.5 * t) * 0.5) * 0.7 + noise() * 0.1) * Math.sin(Math.PI * k) ** 1.6 * 0.12, 0.12),
  dusk: (ctx: BaseAudioContext) => synth(ctx, 0.8, (t, k) => (Math.sin(TAU * 146.83 * t) * Math.exp(-t * 7) * 0.8 + (t > 0.14 ? Math.sin(TAU * 1760 * t) * Math.exp(-(t - 0.14) * 9) * 0.22 : 0)) * Math.min(1, t * 90) * Math.min(1, (1 - k) * 10) * 0.2, 0.2),
  mushrooms: (ctx: BaseAudioContext) => synth(ctx, 0.2, (t, k, turn) => Math.sin(turn(190 + 330 * k ** 1.7)) * Math.sin(Math.PI * k) ** 0.7 * 0.17, 0.17), // plop
  embers: (ctx: BaseAudioContext) => { const lp = lowpass(ctx.sampleRate); let pop = 0; return synth(ctx, 0.45, (_t, k) => { if (Math.random() < 0.0022 * (1 - k)) pop = 0.5 + Math.random(); pop *= 0.985; return (noise() * pop + lp(noise(), 900) * 0.25) * (1 - k) * 0.15; }, 0.15); },
  flames: (ctx: BaseAudioContext) => { const lp = lowpass(ctx.sampleRate); return synth(ctx, 0.42, (_t, k) => lp(noise(), 300 + 1500 * Math.sin(Math.PI * k)) * Math.sin(Math.PI * k ** 0.6) * 0.5, 0.2); },
  lava: (ctx: BaseAudioContext) => { const lp = lowpass(ctx.sampleRate); return synth(ctx, 0.5, (t, k, turn) => (Math.sin(turn(74 + 60 * Math.exp(-t * 14))) * Math.exp(-t * 8) + lp(noise(), 2600) * 0.3 * (1 - k) * Math.min(1, t * 14)) * Math.min(1, t * 120) * Math.min(1, (1 - k) * 8) * 0.24, 0.24); },
} satisfies Record<Step, (ctx: BaseAudioContext) => AudioBuffer>;

export type TreadVoice = `tread:${Step}`;
export const TREAD_VOICES = Object.fromEntries(Object.entries(MADE).map(([id, make]) => [`tread:${id}`, make])) as Record<TreadVoice, (ctx: BaseAudioContext) => AudioBuffer>;

/** The way up the scale and down again, in half tones, of the kinds that have a note. */
const RUN = [0, 4, 7, 9, 12, 16, 12, 9, 7, 4, 2, 7] as const;
const TUNED: ReadonlySet<Step> = new Set(['flowers', 'frost', 'crystals', 'webs', 'wisps', 'dusk', 'stars']);
/** How fast the voice of the `n`th step goes: its note, or for a kind that has none a little off the last. */
export const noteOf = (step: Step, n: number, random: () => number = Math.random): number => (TUNED.has(step) ? 2 ** (RUN[n % RUN.length]! / 12) : 0.9 + random() * 0.2);
