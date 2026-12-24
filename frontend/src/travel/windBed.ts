// windBed.ts: the wind past the ears, one looping noise whose pitch and loudness follow the speed. Built at the first
// flight, stopped a second after the last.
import { getAudioBridge } from '../audio/audioBridge.ts';

type Nodes = { ctx: AudioContext; src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };

/** The noise itself, SECONDS of it, and the last tenth of it fades into the first, so that the loop has no click. */
const SECONDS = 3, SEAM = SECONDS / 10;
function hiss(ctx: AudioContext) {
  const len = Math.floor(ctx.sampleRate * SECONDS), buffer = ctx.createBuffer(1, len, ctx.sampleRate), d = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < len; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; d[i] = low; }
  const seam = Math.floor(ctx.sampleRate * SEAM);
  for (let i = 0; i < seam; i++) { const k = i / seam; d[len - seam + i] = d[len - seam + i] * (1 - k) + d[i] * k; }
  return buffer;
}

export function makeWindBed() {
  let nodes: Nodes | null = null, quietAt = 0;
  let noise: AudioBuffer | null = null; // kept: every haul on the hook is a flight, and making it takes the frame they leap in
  const build = (ctx: AudioContext, to: AudioNode): Nodes => {
    if (noise?.sampleRate !== ctx.sampleRate) noise = hiss(ctx);
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true; src.loopStart = SEAM; src.loopEnd = SECONDS;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.Q.value = 0.7; filter.frequency.value = 300;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(to);
    src.start();
    return { ctx, src, filter, gain };
  };
  const stop = () => {
    if (!nodes) return;
    try { nodes.src.stop(); } catch { /* a closed context has stopped it already */ }
    nodes.gain.disconnect();
    nodes = null;
  };
  return {
    /** The flight's speed, m/s; 0 for none. */
    set(speed: number) {
      const { ctx, busInput } = getAudioBridge();
      if (nodes && nodes.ctx !== ctx) stop();
      if (speed > 0 && !nodes && ctx && busInput) nodes = build(ctx, busInput);
      if (!nodes) return;
      const now = nodes.ctx.currentTime;
      const k = Math.min(1, speed / 38);
      nodes.gain.gain.setTargetAtTime(speed > 0 ? 0.03 + 0.2 * k * k : 0, now, speed > 0 ? 0.18 : 0.12);
      nodes.filter.frequency.setTargetAtTime(260 + 1250 * k * k, now, 0.2);
      if (speed > 0) quietAt = now;
      else if (now - quietAt > 1) stop();
    },
    stop,
  };
}
