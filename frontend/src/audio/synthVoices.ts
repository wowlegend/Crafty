import { limitPeak } from './headroom.ts';
import { makePhaseAccumulator, sawFromPhase as saw, triangleFromPhase as triangle } from './phase.ts';

// synthVoices.ts: the sounds that are made here, sample by sample: those no recording is of (sfxManifest.json), and plain ones for what hands and
// feet do until the recordings are here, which on a slow line is the first half minute.

const TAU = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;

/** `seconds` of `at(t, k, turn)`, the sample at `t` seconds, `k` of the way through. `turn(f)`, asked once a sample, is the phase of a pitch that moves. */
function synth(ctx: BaseAudioContext, seconds: number, at: (t: number, k: number, turn: (f: number) => number) => number, peak = 0.98) {
  const rate = ctx.sampleRate, buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate), d = buffer.getChannelData(0), turn = makePhaseAccumulator(rate);
  for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] = at(t, t / seconds, turn); }
  limitPeak(d, peak);
  return buffer;
}

/** A phrase in a verb's own key, played at its one great moment: `notes`, each begun `step` after the last and ringing for `ring` seconds. */
const motif = (notes: readonly number[], step: number, ring: number, wave: (phase: number, t: number) => number) => (ctx: BaseAudioContext) =>
  synth(ctx, step * (notes.length - 1) + ring, (time) => notes.reduce((sum, f, n) => {
    const t = time - n * step;
    return t < 0 || t > ring ? sum : sum + wave(TAU * f * t, t) * Math.min(t * 30, 1) * Math.exp(-t * 5) * 0.3;
  }, 0), 0.95);

/** The brass of the rewards: `t` seconds into a note that is held for `hold` and gone `fade` after. */
const brass = (f: number, t: number, hold: number, fade: number, buzz: number) => (t < 0 || t > hold + fade ? 0
  : (triangle(TAU * f * t) * 0.4 + saw(TAU * f * t) * buzz) * Math.min(t * 30, 1) * Math.exp(-Math.max(t - hold, 0) * 8));
const [C5, E5, G5, C6] = [523.25, 659.25, 783.99, 1046.5];

/** One tone that dies away. */
const tone = (f: number, seconds: number, wave: (phase: number) => number) => (ctx: BaseAudioContext) => synth(ctx, seconds, (t) => wave(TAU * f * t) * Math.exp(-t * 5) * 0.3);

/** Heard until the recorded ones have come, and at the title, where they are not asked for yet. */
const STAND_INS = {
  uiOpen: (ctx: BaseAudioContext) => synth(ctx, 0.13, (t, k, turn) => Math.sin(turn(480 + 260 * k)) * Math.min(t * 60, 1) * Math.exp(-t * 9) * 0.22),
  uiClose: (ctx: BaseAudioContext) => synth(ctx, 0.13, (t, k, turn) => Math.sin(turn(620 - 220 * k)) * Math.min(t * 60, 1) * Math.exp(-t * 10) * 0.2),
  footstep: (ctx: BaseAudioContext) => synth(ctx, 0.05, (_, k) => noise() * Math.exp(-k * 10) * 0.1),
  jump: tone(300, 0.2, Math.sin),
  blockPlace: tone(200, 0.1, (p) => (Math.sin(p) > 0 ? 1 : -1)),
  pickup: tone(400, 0.1, Math.sin),
  craft: tone(350, 0.3, triangle),
  swing: (ctx: BaseAudioContext) => synth(ctx, 0.3, (t, k, turn) => (noise() * 0.8 + Math.sin(turn(80 + t * 200)) * 0.2) * Math.sin(Math.PI * k) * 0.2),
  heavyReady: (ctx: BaseAudioContext) => synth(ctx, 0.18, (t, k, turn) => {
    const p = turn(900 + 1400 * k);
    return (Math.sin(p) + Math.sin(p * 1.5) * 0.35) * Math.min(t * 300, 1) * Math.exp(-t * 18) * 0.3;
  }),
  parry: (ctx: BaseAudioContext) => synth(ctx, 0.4, (t) => (
    Math.sin(TAU * 1760 * t) + Math.sin(TAU * 2793 * t) * 0.6 + Math.sin(TAU * 4410 * t) * 0.25 * Math.exp(-t * 20)) * Math.min(t * 400, 1) * Math.exp(-t * 7) * 0.28 + Math.max(0, 1 - t / 0.004) * 0.3),
  magicCast: (ctx: BaseAudioContext) => synth(ctx, 0.6, (t, k, turn) => Math.sin(turn(440 + Math.sin(t * 30) * 150)) * Math.sin(Math.PI * k) * Math.exp(-t * 1.5) * 0.2),
  magicHit: (ctx: BaseAudioContext) => synth(ctx, 0.3, (t, _, turn) => (noise() * 0.4 + Math.sin(turn(300 + Math.sin(t * 50) * 200)) * 0.6) * Math.exp(-t * 8) * 0.3),
  aggroGrowl: (ctx: BaseAudioContext) => synth(ctx, 0.34, (t, k, turn) => {
    const p = turn(130 + 60 * Math.exp(-k * 6) - 40 * k);
    return (saw(p) * 0.55 + Math.sin(p * 1.5) * 0.4 + noise() * Math.exp(-t * 10) * 0.4) * Math.min(t * 60, 1) * Math.exp(-t * 5.5) * 0.42;
  }),
};

export const VOICES = {
  ...STAND_INS,
  motifWildheart: motif([110, 130.81, 164.81], 0.11, 0.352, saw), // the beast wakes
  motifSoulbind: motif([196, 246.94, 293.66, 392], 0.09, 0.288, triangle), // a soul joins
  motifElemancer: motif([261.63, 329.63, 369.99, 493.88], 0.09, 0.288, (p, t) => Math.sin(p) + Math.sin(p * 2) * 0.25 * Math.exp(-t * 8)), // the day's first burning ground
  // Low health: a lub and a softer dub, low enough to be dread under the music and no alarm.
  heartbeat: (ctx: BaseAudioContext) => {
    const beat = (t: number, f: number, loud: number) => (t < 0 ? 0 : Math.sin(TAU * f * t) * Math.exp(-t * 22) * loud);
    return synth(ctx, 0.45, (t) => (beat(t, 58, 0.85) + beat(t - 0.16, 52, 0.6)) * 0.7);
  },
  // Three bells up a major chord.
  dawnChime: (ctx: BaseAudioContext) => synth(ctx, 1, (time) => [C5, E5, G5].reduce((sum, f, n) => {
    const t = time - n * 0.16;
    return t < 0 ? sum : sum + (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2 * t) * 0.3 + Math.sin(TAU * f * 3 * t) * 0.12) * Math.exp(-t * 4.5);
  }, 0) * 0.3),
  // A reward: four notes up, the last held.
  fanfare: (ctx: BaseAudioContext) => synth(ctx, 0.7, (t) => (
    brass(C5, t, 0.16, 0.12, 0.4) + brass(E5, t - 0.12, 0.16, 0.12, 0.4) + brass(G5, t - 0.24, 0.18, 0.12, 0.4) + brass(C6, t - 0.36, 0.34, 0.12, 0.4)) * 0.3),
  // The dragon's fall and the ending: a quicker run up into the whole chord.
  victory: (ctx: BaseAudioContext) => synth(ctx, 1.3, (time) => {
    const run = [C5, E5, G5, C6].reduce((sum, f, n) => sum + brass(f, time - n * 0.1, 0.12, 0.1, 0.3), 0), t = time - 0.42;
    if (t < 0) return run * 0.28;
    return (run + (triangle(TAU * C5 * t) + triangle(TAU * E5 * t) + triangle(TAU * G5 * t) + triangle(TAU * C6 * t)) * 0.18 * Math.min(t * 20, 1) * Math.exp(-Math.max(t - 0.6, 0) * 4)) * 0.28;
  }),
  levelUp: (ctx: BaseAudioContext) => synth(ctx, 1.5, (t, k) => (
    Math.sin(TAU * 440 * t) + Math.sin(TAU * 554.37 * t) + Math.sin(TAU * 659.25 * t) + Math.sin(TAU * 880 * t) * 0.5) * Math.sin(Math.PI * k) * Math.exp(-t * 0.8) * 0.1),
  defeat: (ctx: BaseAudioContext) => synth(ctx, 0.8, (t, _, turn) => Math.sin(turn(200 - t * 150)) * Math.exp(-t * 2) * 0.3),
  // Something breaks, or is struck, that is of no stuff the bank has.
  blockBreak: (ctx: BaseAudioContext) => synth(ctx, 0.15, (t) => saw(TAU * 150 * t) * Math.exp(-t * 5) * 0.3),
  hit: (ctx: BaseAudioContext) => synth(ctx, 0.15, (t) => (noise() * 0.7 + Math.sin(TAU * 120 * t) * 0.3) * Math.exp(-t * 12) * 0.4),
  // Taken up: a weightless rise.
  grab: (ctx: BaseAudioContext) => synth(ctx, 0.3, (t, k, turn) => {
    const p = turn(220 + 300 * k);
    return (triangle(p) * 0.5 + Math.sin(p * 2 ** (4 / 12)) * 0.3 + Math.sin(p * 2 ** (8 / 12)) * 0.18) * Math.min(t * 30, 1) * Math.exp(-t * 7) * 0.35;
  }),
  hurl: (ctx: BaseAudioContext) => {
    let low = 0;
    return synth(ctx, 0.3, (t, k, turn) => {
      low += (0.45 - 0.38 * k) * (noise() - low);
      return (low * 0.8 + Math.sin(turn(600 - 450 * k)) * 0.25) * Math.min(t * 25, 1) * Math.exp(-t * 6) * 0.5;
    });
  },
  // A picture is taken: the blind goes up, and comes down a little lower.
  shutter: (ctx: BaseAudioContext) => {
    const blade = (t: number, f: number, loud: number) => (t < 0 ? 0 : (noise() * 0.7 + Math.sin(TAU * f * t) * 0.5) * Math.min(t * 2000, 1) * Math.exp(-t * 95) * loud);
    return synth(ctx, 0.2, (t) => (blade(t, 1900, 0.8) + blade(t - 0.075, 1250, 1)) * 0.4);
  },
  // The snare closes: G up to C, where it rests.
  bind: (ctx: BaseAudioContext) => synth(ctx, 0.45, (t, _, turn) => {
    const p = turn(t < 0.18 ? 392 : C5);
    return (triangle(p) * 0.55 + Math.sin(p * 2) * 0.2) * Math.min(t * 25, 1) * Math.exp(-t * 4.5) * 0.4;
  }),
};
