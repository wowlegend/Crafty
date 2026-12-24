// voices.ts: what a drop sounds like: a wisp breathed in, and a rare thing come down. What each strikes the ground with is strikes.ts.
import { limitPeak } from '../audio/headroom.ts';

const TAU = Math.PI * 2;
function made(ctx: BaseAudioContext, seconds: number, at: (t: number) => number, peak: number) {
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = at(i / rate) * Math.min(1, (seconds - i / rate) * 40);
  limitPeak(d, peak);
  return buffer;
}
/** A glass bell struck with a finger: `hz` and its own high partials, the higher the sooner gone. */
const bell = (t: number, hz: number, dies: number) => (t < 0 ? 0 : Math.min(1, t * 260) * (Math.sin(TAU * hz * t) * Math.exp(-t * dies) + 0.3 * Math.sin(TAU * hz * 2.003 * t) * Math.exp(-t * dies * 1.6) + 0.14 * Math.sin(TAU * hz * 4.18 * t) * Math.exp(-t * dies * 3.4)));

export const DROP_VOICES = {
  // A soft bell with a breath in front of it. Each of a run is played a step higher (SoundManager.tsx playWisp).
  wisp: (ctx: BaseAudioContext) => {
    let air = 0;
    return made(ctx, 0.62, (t) => {
      air += ((Math.random() * 2 - 1) - air) * 0.32;
      return bell(t - 0.012, 587.33, 7.5) * 0.5 + bell(t - 0.02, 880, 10) * 0.16 + air * Math.min(1, t * 60) * Math.exp(-t * 17) * 0.24;
    }, 0.5);
  },
  // Four bells up an open chord over a hum that swells and goes: heard across a field, and never mistaken for a coin.
  rareDrop: (ctx: BaseAudioContext) => made(ctx, 2.1, (t) => {
    const hum = Math.min(1, t * 7) * Math.exp(-t * 2.4) * (Math.sin(TAU * 146.83 * t) * 0.5 + Math.sin(TAU * 220.4 * t) * 0.34 + Math.sin(TAU * 293.2 * t) * 0.2);
    return hum * 0.55 + bell(t, 587.33, 3) * 0.42 + bell(t - 0.075, 880, 2.8) * 0.36 + bell(t - 0.15, 1174.66, 2.6) * 0.3 + bell(t - 0.235, 1480, 2.4) * 0.26;
  }, 0.72),
};
