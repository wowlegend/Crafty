import { bell, bellAt } from '../voices.ts';
import { noise, synth } from '../../audio/synth.ts';
import { makePhaseAccumulator } from '../../audio/phase.js';
import type { Voices } from '../types.ts';

/** The Mirror Shrine's voices, `(ctx) => AudioBuffer`, by name. */
export const VOICES = {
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
    const phase = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 2.2, (_t, k) => { lp += (noise() - lp) * (0.02 + 0.2 * k * k); return (lp * 2.4 + 0.3 * Math.sin(phase(60 + 30 * k))) * k * k * 0.8; });
  },
  shadePass: (ctx) => {
    let lp = 0;
    return synth(ctx, 0.45, (_t, k) => { lp += (noise() - lp) * 0.2; return lp * Math.sin(Math.PI * k) * 0.8; });
  },
  shadeTear: (ctx) => {
    let last = 0;
    const phase = makePhaseAccumulator(ctx.sampleRate);
    return synth(ctx, 0.9, (t, k) => { const n = noise(), hi = n - last * 0.7; last = n; return (hi * 0.5 * Math.exp(-t * 6) + bellAt(phase(880 - 300 * k), t, 5) * 0.4) * (1 - k); });
  },
  // The sunstone thrown: a bright chord that opens all at once and hangs in the air.
  sunFlash: (ctx) => synth(ctx, 1.3, (t, k) => (bell(659, t, 3.2) * 0.3 + bell(988, t, 4) * 0.28 + bell(1319, t, 5) * 0.2 + noise() * 0.5 * Math.exp(-t * 26)) * Math.min(1, t * 240) * (1 - k)),
} satisfies Voices;
