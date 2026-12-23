// voices.js — the missions' own sounds, synth, registered into the bank when their chunk installs. The mix by ear is Kevin's.
import { limitPeak } from '../audio/headroom.js';

const TAU = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;

function synth(ctx, seconds, fn, peak = 0.9) {
  if (!ctx) return null;
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / ctx.sampleRate, i / n);
  limitPeak(d, peak);
  return buffer;
}

// A bell's partials over its hum note: [ratio, loudness, how fast it dies]. The minor third is what makes it a bell.
const PARTIALS = [[0.5, 0.5, 0.7], [1, 0.8, 1], [1.2, 0.5, 1.4], [1.5, 0.28, 1.9], [2, 0.5, 2.2], [2.67, 0.2, 3.4], [4.1, 0.14, 5.5]];
const bell = (f, t, decay) => {
  let v = 0;
  for (const [r, a, d] of PARTIALS) v += a * Math.sin(TAU * f * r * t + r) * Math.exp(-t * decay * d);
  return v + noise() * 0.5 * Math.exp(-t * 90);
};

/** The missions' voices, `(ctx) => AudioBuffer`, by name. */
export const MISSION_VOICES = Object.freeze({
  tideBell: (ctx) => synth(ctx, 2.6, (t, k) => bell(392, t, 1.5) * 0.5 * (1 - k)),
  greatBell: (ctx) => synth(ctx, 6, (t, k) => (bell(98, t, 0.5) + 0.4 * Math.sin(TAU * 49 * t) * Math.exp(-t * 0.6)) * 0.6 * (1 - k)),
  // The Toll in the player's hand: the same bell, struck and thrown outward.
  toll: (ctx) => synth(ctx, 1.6, (t, k) => (bell(196, t, 2.6) * 0.5 + noise() * 0.3 * Math.exp(-t * 14)) * (1 - k)),
  clang: (ctx) => synth(ctx, 0.5, (t) => (Math.sin(TAU * 1240 * t) * 0.4 + Math.sin(TAU * 1893 * t) * 0.3 + noise() * 0.4 * Math.exp(-t * 60)) * Math.exp(-t * 14)),
  crustCrack: (ctx) => synth(ctx, 0.9, (t, k) => {
    const chips = noise() * (Math.sin(TAU * 23 * t * (1 - 0.5 * k)) > 0.6 ? 1 : 0.15);
    return (chips * Math.exp(-t * 4.5) + Math.sin(TAU * (90 - 40 * k) * t) * Math.exp(-t * 7)) * 0.7;
  }),
  // The water on its way: a low rush that swells and settles.
  tideTurn: (() => {
    return (ctx) => {
      let lp = 0;
      return synth(ctx, 3.6, (t, k) => {
        lp += (noise() - lp) * (0.03 + 0.05 * Math.sin(Math.PI * k));
        return (lp * 3.2 + 0.12 * Math.sin(TAU * (38 + 6 * Math.sin(3 * t)) * t)) * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.7 * 0.6;
      });
    };
  })(),
  splash: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.7, (t, k) => { lp += (noise() - lp) * (0.5 * (1 - k) + 0.05); return lp * Math.min(1, t * 60) * Math.exp(-t * 6) * 0.8; });
  },
  gateOpen: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.2, (t, k) => { lp += (noise() - lp) * 0.06; return (lp * 3 * (0.6 + 0.4 * Math.sin(TAU * 11 * t)) + 0.2 * Math.sin(TAU * 44 * t)) * Math.sin(Math.PI * k) * 0.7; });
  },
  // A stone mirror ground round on its foot, and the ring of its glass as it settles.
  mirrorTurn: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.7, (t, k) => {
      lp += (noise() - lp) * 0.12;
      return lp * 1.6 * Math.sin(Math.PI * Math.min(1, k * 2)) * 0.5 + (t > 0.28 ? bell(1174, t - 0.28, 7) * 0.12 : 0);
    });
  },
  // A stone eye waking: two warm notes over a low breath.
  eyeOpen: (ctx) => synth(ctx, 1.6, (t, k) => (bell(523, t, 3) * 0.3 + (t > 0.2 ? bell(784, t - 0.2, 2.4) * 0.35 : 0)) * (1 - k)),
  // The Gloam: a breath drawn backwards, a blow that meets only air, and its dark torn open.
  shadeWake: (ctx) => {
    let lp = 0;
    return synth(ctx, 2.2, (t, k) => { lp += (noise() - lp) * (0.02 + 0.2 * k * k); return (lp * 2.4 + 0.3 * Math.sin(TAU * (60 + 30 * k) * t)) * k * k * 0.8; });
  },
  shadePass: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.45, (_t, k) => { lp += (noise() - lp) * 0.2; return lp * Math.sin(Math.PI * k) * 0.8; });
  },
  shadeTear: (ctx) => {
    let last = 0;
    return synth(ctx, 0.9, (t, k) => { const n = noise(), hi = n - last * 0.7; last = n; return (hi * 0.5 * Math.exp(-t * 6) + bell(880 - 300 * k, t, 5) * 0.4) * (1 - k); });
  },
  // Four notes up, the last a bell's.
  missionWon: (ctx) => synth(ctx, 2.8, (t, k) => {
    let v = 0;
    [392, 494, 587, 784].forEach((f, i) => { const s = t - i * 0.17; if (s > 0) v += bell(f, s, i === 3 ? 1.6 : 4.5) * 0.4; });
    return v * (1 - k);
  }),
});
