// The thunder of a herd that runs (world/HerdsView.tsx): four seconds of hooves by the hundred, made once and gone round and round, louder and brighter the nearer they come.
import type { Camera } from 'three';
import { getAudioBridge } from './audioBridge.ts';
import { ownVoice } from './voiceMaker.ts';

/** Says each frame how many run, how far off and where; the sound starts with the first and is let go once they stand. */
export function hooves() {
  const thunder = ownVoice('hooves');
  let plays: { from: AudioBufferSourceNode; dull: BiquadFilterNode; loud: GainNode; side: StereoPannerNode } | null = null;
  return (runs: number, far: number, camera: Camera | null, x: number, z: number) => {
    const { ctx, busInput } = getAudioBridge(), much = Math.min(1, runs / 14) / (1 + far / 16);
    if (!ctx || !busInput || ctx.state !== 'running') return;
    if (!plays) {
      if (much < 0.03) return;
      const kept = thunder(ctx);
      if (!kept) return;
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
