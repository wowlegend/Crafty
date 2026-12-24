// stormBed.ts: the storm's looping bed, a hiss of rain over a low rumble, brought up and down by how hard it falls.
import { glide } from './glide.ts';
import { steadyNoise } from './noise.ts';

export function createStormBed(ctx: BaseAudioContext, destination: AudioNode) {
  let beds: { src: AudioBufferSourceNode; gain: AudioParam; loud: number }[] | null = null;

  const bed = (type: BiquadFilterType, hz: number, q: number, loud: number) => {
    const now = ctx.currentTime, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), out = ctx.createGain();
    src.buffer = steadyNoise(ctx, 2.0); src.loop = true;
    filter.type = type; filter.frequency.setValueAtTime(hz, now); filter.Q.setValueAtTime(q, now);
    out.gain.setValueAtTime(0, now);
    src.connect(filter); filter.connect(out); out.connect(destination);
    src.start(now);
    return { src, gain: out.gain, loud };
  };

  return {
    start() { beds ??= [bed('bandpass', 2400, 0.6, 0.05), bed('lowpass', 140, 0.4, 0.07)]; },
    /** `level` 0 to 1. */
    setIntensity(level: number) { for (const b of beds ?? []) glide(b.gain, b.loud * level, ctx.currentTime, 1.2); },
    stop() {
      for (const b of beds ?? []) { glide(b.gain, 0, ctx.currentTime, 0.8); b.src.stop(ctx.currentTime + 1); }
      beds = null;
    },
    get active() { return beds !== null; },
  };
}
