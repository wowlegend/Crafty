// The sound of a flock that takes off (world/birds.ts): many small claps of wings, close together, which thin out as they draw away.
import type { Camera } from 'three';
import type { Kind } from '../world/birds.ts';
import { getAudioBridge } from './audioBridge.ts';
import { steadyNoise } from './noise.ts';

let noise: AudioBuffer | null = null;
/** How low a wing sounds, Hz: a dove's claps, a finch's whirrs. */
const VOICE: Readonly<Record<Kind, number>> = { dove: 900, lark: 1700, finch: 2300, parrot: 700, gull: 620, bunting: 2000, egret: 460 };

export function playWings(kind: Kind, away: number, camera: Camera, at: { x: number; z: number }) {
  const { ctx, busInput } = getAudioBridge();
  if (!ctx || !busInput || ctx.state !== 'running') return;
  noise ??= steadyNoise(ctx, 2);
  const now = ctx.currentTime + 0.05, e = camera.matrixWorld.elements, right = ((at.x - e[12]!) * e[0]! + (at.z - e[14]!) * e[2]!) / Math.max(1, away);
  const side = ctx.createStereoPanner(), all = ctx.createGain();
  side.pan.value = Math.max(-0.7, Math.min(0.7, right)); all.gain.value = 0.34 / (1 + away / 9);
  all.connect(side).connect(busInput);
  // Seven wings that one can make out; the rest are lost in them.
  for (let bird = 0; bird < 7; bird++) {
    const from = ctx.createBufferSource(), band = ctx.createBiquadFilter(), claps = ctx.createGain(), start = now + bird * 0.045 + Math.random() * 0.05, rate = 10 + Math.random() * 3, last = 1.5 + Math.random() * 0.8;
    from.buffer = noise; from.loop = true;
    band.type = 'bandpass'; band.frequency.value = VOICE[kind] * (0.8 + Math.random() * 0.5); band.Q.value = 0.8;
    claps.gain.setValueAtTime(0, start);
    for (let t = 0; t < last; t += 1 / rate) {
      const loud = (1 - t / last) ** 1.6 * (0.7 + Math.random() * 0.3);
      claps.gain.setValueAtTime(0.02 * loud, start + t);
      claps.gain.linearRampToValueAtTime(loud, start + t + 0.012);
      claps.gain.exponentialRampToValueAtTime(0.02 * loud + 1e-4, start + t + 0.07);
    }
    claps.gain.linearRampToValueAtTime(0, start + last + 0.05);
    from.connect(band).connect(claps).connect(all);
    from.start(start, Math.random()); from.stop(start + last + 0.1);
    if (bird === 6) from.onended = () => side.disconnect();
  }
}
