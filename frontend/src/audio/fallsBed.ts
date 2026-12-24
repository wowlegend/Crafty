// The sound of a waterfall (world/torrents.ts): a low roar that is there long before one sees the water, and close by the hiss of all that strikes the rock.
import { glide } from './glide.ts';
import { getAudioBridge } from './audioBridge.ts';
import { steadyNoise } from './noise.ts';

/** From how far it is heard, metres, and how loud it is at its foot: a bed under everything, as loud as heavy rain. */
export const HEARD = 260;
const ROAR = 0.2, HISS = 0.05, SOFT = 0.5;

export function createFallsBed() {
  let bed: ReturnType<typeof build> | null = null;
  const build = (ctx: AudioContext, to: AudioNode) => {
    const noise = ctx.createBufferSource(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), roar = ctx.createGain(), hiss = ctx.createGain(), side = ctx.createStereoPanner();
    noise.buffer = steadyNoise(ctx, 5); noise.loop = true;
    low.type = 'lowpass'; low.frequency.value = 300; low.Q.value = 0.3; high.type = 'bandpass'; high.frequency.value = 3600; high.Q.value = 0.4;
    roar.gain.value = 0; hiss.gain.value = 0;
    noise.connect(low).connect(roar).connect(side); noise.connect(high).connect(hiss).connect(side); side.connect(to);
    noise.start();
    return { ctx, noise, low, roar, hiss, side };
  };
  const stop = () => {
    if (!bed) return;
    const { ctx, noise, roar, hiss, side } = bed, now = ctx.currentTime;
    glide(roar.gain, 0, now, SOFT); glide(hiss.gain, 0, now, SOFT);
    noise.onended = () => side.disconnect();
    noise.stop(now + SOFT + 0.1);
    bed = null;
  };
  return {
    /** The nearest falling water, `away` metres off and `right` (-1 to 1) of where the listener looks; a few times a second. */
    hear(away: number, right: number) {
      const { ctx, busInput } = getAudioBridge();
      if (away > HEARD || !ctx || !busInput || ctx.state !== 'running') { stop(); return; }
      bed ??= build(ctx, busInput);
      const now = ctx.currentTime, near = 1 - away / HEARD;
      glide(bed.roar.gain, ROAR * near ** 2.4, now, SOFT);
      glide(bed.hiss.gain, HISS * near ** 7, now, SOFT);
      glide(bed.low.frequency, 260 + 1300 * near ** 3, now, SOFT); // air takes the high of it first
      glide(bed.side.pan, right * Math.min(0.7, away / 60), now, SOFT);
    },
    stop,
  };
}
