// voices.ts: fishing's own sounds, synth, added to the bank with its chunk.
import { noise, synth } from '../audio/synth.ts';
import { TAU } from '../utils/maths.ts';

/** A voice of `seconds`, let go at its end; `noise(cut)` is the next of a noise with that much of it let through. */
const voice = (seconds: number, fn: (t: number, noise: (cut: number) => number) => number, peak = 0.85) => (ctx: BaseAudioContext) => {
  let low = 0;
  const hiss = (cut: number) => { low += (noise() - low) * cut; return low; };
  return synth(ctx, seconds, (t) => fn(t, hiss) * Math.min(1, (seconds - t) * 40), peak);
};
const bump = (t: number, at: number, w: number) => Math.exp(-Math.pow((t - at) / w, 2));
/** A drop of water: a note that climbs as its bubble shrinks. */
const plip = (t: number, at: number, f: number, k = 1) => (t < at ? 0 : k * Math.sin(TAU * (f + 900 * (t - at)) * (t - at)) * Math.exp(-(t - at) * 26));
const note = (t: number, at: number, f: number, k: number, die = 5) => (t < at ? 0 : k * (Math.sin(TAU * f * (t - at)) + 0.3 * Math.sin(TAU * 2 * f * (t - at)) + 0.12 * Math.sin(TAU * 3 * f * (t - at))) * Math.exp(-(t - at) * die));

export const FISHING_VOICES = {
  // The rod's whip and the reel running out.
  splashCast: voice(0.75, (t, noise) => noise(0.3 + 0.5 * bump(t, 0.09, 0.05)) * (1.3 * bump(t, 0.09, 0.05) + 0.22 * Math.exp(-t * 3) * Math.pow(Math.max(0, Math.sin(TAU * (60 - 38 * t) * t)), 8))),
  splash: voice(0.5, (t, noise) => 0.5 * noise(0.35) * Math.exp(-t * 16) + plip(t, 0.02, 520, 0.6) + plip(t, 0.1, 760, 0.3)),
  nibble: voice(0.3, (t) => plip(t, 0, 880, 0.5) + plip(t, 0.09, 1100, 0.3)),
  reelClick: voice(0.06, (t, noise) => noise(0.8) * Math.exp(-t * 260) + 0.5 * Math.sin(TAU * 1900 * t) * Math.exp(-t * 190), 0.16),
  // The one to act on: a deep gulp and a bright drop over it.
  biteDown: voice(0.7, (t, noise) => 0.8 * Math.sin(TAU * (210 - 210 * t) * t) * Math.exp(-t * 9) + 0.7 * noise(0.4) * Math.exp(-t * 11) + note(t, 0.05, 1174, 0.3, 9)),
  strike: voice(0.35, (t, noise) => noise(0.5) * bump(t, 0.03, 0.02) + 0.6 * Math.sin(TAU * (240 + 500 * t) * t) * Math.exp(-t * 14)),
  fishRun: voice(0.8, (t, noise) => 0.6 * noise(0.45) * Math.exp(-t * 7) + 0.4 * Math.exp(-t * 2.4) * Math.pow(Math.max(0, Math.sin(TAU * (74 - 22 * t) * t)), 10)),
  lineSnap: voice(0.5, (t, noise) => noise(0.8) * Math.exp(-t * 90) + 0.7 * Math.sin(TAU * (520 - 700 * t) * t) * Math.exp(-t * 16)),
  lineIn: voice(0.5, (t, noise) => 0.5 * noise(0.6) * Math.pow(Math.max(0, Math.sin(TAU * (26 + 30 * t) * t)), 10) + plip(t, 0.02, 600, 0.3)),
  fishCatch: voice(0.9, (t, noise) => 1.1 * noise(0.5) * Math.exp(-t * 7) + plip(t, 0.12, 700, 0.3) + plip(t, 0.22, 940, 0.25) + plip(t, 0.34, 820, 0.2)),
  // The Tidewyrm out of the water: a low call with the sea running off it; and down again, the whole bay at once.
  wyrmRear: voice(1.6, (t, noise) => { const f = 74 + 40 * Math.sin(Math.min(1, t / 0.9) * Math.PI); return 0.5 * bump(t, 0.6, 0.45) * Math.sign(Math.sin(TAU * f * t)) * (0.6 + 0.4 * Math.sin(TAU * 23 * t)) * 0.6 + 0.5 * bump(t, 0.6, 0.5) * Math.sin(TAU * f * 0.5 * t) + 0.5 * noise(0.3) * Math.exp(-t * 2); }),
  wyrmSlam: voice(1.5, (t, noise) => 0.9 * Math.sin(TAU * (70 - 26 * t) * t) * Math.exp(-t * 5) + 1.5 * noise(0.28) * Math.exp(-t * 3)),
  catchSmall: voice(0.9, (t) => note(t, 0, 587, 0.4) + note(t, 0.1, 740, 0.4) + note(t, 0.2, 880, 0.5, 4)),
  catchGreat: voice(2, (t) => note(t, 0, 440, 0.35, 3) + note(t, 0.12, 587, 0.35, 3) + note(t, 0.24, 740, 0.4, 3) + note(t, 0.4, 1174, 0.5, 2) + note(t, 0.52, 880, 0.3, 2)),
};
