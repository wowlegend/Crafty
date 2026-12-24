// synth.ts: what the made voices of each part of the game are written with.
import { limitPeak } from './headroom.ts';
import { makePhaseAccumulator } from './phase.ts';

export const noise = () => Math.random() * 2 - 1;

/** `fn` as a buffer of `seconds`, no louder than `peak`: the sample at `t` seconds, `k` of the way through. `turn(f)`, asked once a sample,
 *  is the phase of a pitch that moves. */
export function synth(ctx: BaseAudioContext, seconds: number, fn: (t: number, k: number, turn: (f: number) => number) => number, peak = 0.9) {
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0), turn = makePhaseAccumulator(rate);
  for (let i = 0; i < n; i++) d[i] = fn(i / rate, i / n, turn);
  limitPeak(d, peak);
  return buffer;
}

// A one-pole low-pass, a filter a sample: `lp(x, hz)`.
export function lowpass(rate: number) {
  let y = 0;
  return (x: number, hz: number) => (y += (x - y) * (1 - Math.exp((-2 * Math.PI * hz) / rate)));
}
