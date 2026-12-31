// The thunder of a herd that runs (world/HerdsView.tsx): four seconds of hooves by the hundred, made once and gone round and round, louder and brighter the nearer they come.
import type { Camera } from 'three';
import { getAudioBridge } from './audioBridge.ts';

const LONG_S = 4;
/** Hooves on turf: each a low knock that falls in pitch, with a little earth thrown up after it; in threes and a rest, as a gallop has them. */
function thunder(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate, n = Math.floor(rate * LONG_S), buffer = ctx.createBuffer(2, n, rate), sides = [buffer.getChannelData(0), buffer.getChannelData(1)] as const;
  const knock = (at: number, pitch: number, loud: number, pan: number) => {
    const from = Math.floor(at * rate), last = Math.floor(rate * 0.13);
    let turn = 0, earth = 0;
    for (let i = 0; i < last; i++) {
      const t = i / rate, fall = Math.exp(-t * 34);
      turn += (pitch * (1 + 1.4 * Math.exp(-t * 70)) * Math.PI * 2) / rate;
      earth += (Math.random() * 2 - 1 - earth) * 0.16;
      const v = (Math.sin(turn) * fall + earth * Math.exp(-t * 52) * 1.1) * loud * Math.min(1, i / 40), k = (from + i) % n;
      sides[0][k]! += v * (1 - pan); sides[1][k]! += v * pan;
    }
  };
  // Eleven that one can make out, each at a stride of its own that fits the round, so nothing stops where it begins again.
  for (let beast = 0; beast < 11; beast++) {
    const strides = 9 + (beast % 3), first = Math.random() * 0.4, pitch = 58 + Math.random() * 42, loud = 0.1 + Math.random() * 0.16, pan = 0.15 + Math.random() * 0.7;
    for (let s = 0; s < strides; s++) for (const [i, foot] of [0, 0.11, 0.24, 0.36].entries()) knock(first + ((s + foot) / strides) * LONG_S + Math.random() * 0.012, pitch * (1 + i * 0.05), loud * (0.7 + Math.random() * 0.5), pan);
  }
  return buffer;
}

/** Says each frame how many run, how far off and where; the sound starts with the first and is let go once they stand. */
export function hooves() {
  let kept: AudioBuffer | null = null, plays: { from: AudioBufferSourceNode; dull: BiquadFilterNode; loud: GainNode; side: StereoPannerNode } | null = null;
  return (runs: number, far: number, camera: Camera | null, x: number, z: number) => {
    const { ctx, busInput } = getAudioBridge(), much = Math.min(1, runs / 14) / (1 + far / 16);
    if (!ctx || !busInput || ctx.state !== 'running') return;
    if (!plays) {
      if (much < 0.03) return;
      kept ??= thunder(ctx);
      const from = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), loud = ctx.createGain(), side = ctx.createStereoPanner();
      from.buffer = kept; from.loop = true; dull.type = 'lowpass'; dull.frequency.value = 400; loud.gain.value = 0;
      from.connect(dull).connect(loud).connect(side).connect(busInput);
      from.start();
      plays = { from, dull, loud, side };
    }
    const { from, dull, loud, side } = plays, now = ctx.currentTime;
    loud.gain.setTargetAtTime(much * 0.85, now, 0.25);
    dull.frequency.setTargetAtTime(260 + 2600 / (1 + far / 14), now, 0.25);
    if (camera) { const e = camera.matrixWorld.elements; side.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, ((x - e[12]!) * e[0]! + (z - e[14]!) * e[2]!) / Math.max(6, far))), now, 0.2); }
    if (much === 0 && loud.gain.value < 0.004) { from.stop(); side.disconnect(); plays = null; }
  };
}
