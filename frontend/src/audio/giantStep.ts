// A foot of the Wanderer comes down (render/Wanderer.tsx, voices.ts). Far off it is a slow drum behind the hills.
import { getAudioBridge } from './audioBridge.ts';
import { ownVoice } from './voiceMaker.ts';
import { GIANT_STEPS } from './voices.ts';

/** How loud it is close by, and the metres over which that halves; how far sound runs in a second. */
const LOUD = 0.5, HALF = 62, RUNS = 340;
const steps = GIANT_STEPS.map(ownVoice);

/** It comes down `away` metres from who hears it, `side` -1 to their left and 1 to their right. */
export function giantStep(away: number, side: number, water: boolean) {
  const { ctx, busInput } = getAudioBridge(), loud = LOUD * 2 ** (-away / HALF);
  if (!ctx || !busInput || ctx.state !== 'running') return;
  // The first that come down, near or far, have them made.
  const made = steps.map((voice) => voice(ctx)).filter((voice) => voice !== null);
  if (loud < 0.004 || !made.length) return;
  const from = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
  from.buffer = made[Math.floor(Math.random() * made.length)]!; from.playbackRate.value = 0.92 + Math.random() * 0.14;
  dull.type = 'lowpass'; dull.frequency.value = (water ? 260 : 700) * 2 ** (-away / 90) + 90;
  gain.gain.value = loud; pan.pan.value = Math.max(-1, Math.min(1, side)) * 0.8;
  from.connect(dull).connect(gain).connect(pan).connect(busInput);
  from.start(ctx.currentTime + away / RUNS);
  from.onended = () => { pan.disconnect(); };
}
