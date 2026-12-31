// A foot of the Wanderer comes down (render/Wanderer.tsx): one low blow, the earth under it giving, and a few stones that settle. Far off it is a slow drum behind the hills.
import { getAudioBridge } from './audioBridge.ts';

/** How loud it is close by, and the metres over which that halves; how far sound runs in a second. */
const LOUD = 0.5, HALF = 62, RUNS = 340, LONG_S = 2.2;
let made: AudioBuffer[] | null = null;
function steps(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate, n = Math.floor(rate * LONG_S);
  return [0, 1, 2].map((k) => {
    const b = ctx.createBuffer(1, n, rate), out = b.getChannelData(0);
    let turn = 0, earth = 0, deep = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      turn += ((30 + k * 2.5 + 34 * Math.exp(-t * 16)) * Math.PI * 2) / rate;
      earth += (Math.random() * 2 - 1 - earth) * 0.035; deep += (earth - deep) * 0.08;
      // A phone plays nothing under 200 Hz, and hears it by its overtones.
      const knock = Math.sin(turn) + 0.5 * Math.sin(turn * 3) * Math.exp(-t * 7) + 0.34 * Math.sin(turn * 5) * Math.exp(-t * 11);
      out[i] = (knock * Math.exp(-t * 4.6) + (earth * 2.2 * Math.exp(-t * 5) + deep * 9 * Math.exp(-t * 2.2))) * Math.min(1, i / 90);
    }
    for (let s = 0; s < 9; s++) { // what it broke loose
      const from = Math.floor(rate * (0.12 + Math.random() * 1.1)), hz = 420 + Math.random() * 900, loud = 0.05 + Math.random() * 0.07;
      for (let i = 0; i < rate * 0.05 && from + i < n; i++) out[from + i]! += Math.sin((i / rate) * hz * Math.PI * 2) * Math.exp((-i / rate) * 110) * loud * (1 - from / n);
    }
    return b;
  });
}

/** It comes down `away` metres from who hears it, `side` -1 to their left and 1 to their right. */
export function giantStep(away: number, side: number, water: boolean) {
  const { ctx, busInput } = getAudioBridge(), loud = LOUD * 2 ** (-away / HALF);
  if (!ctx || !busInput || ctx.state !== 'running' || loud < 0.004) return;
  made ??= steps(ctx);
  const from = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
  from.buffer = made[Math.floor(Math.random() * made.length)]!; from.playbackRate.value = 0.92 + Math.random() * 0.14;
  dull.type = 'lowpass'; dull.frequency.value = (water ? 260 : 700) * 2 ** (-away / 90) + 90;
  gain.gain.value = loud; pan.pan.value = Math.max(-1, Math.min(1, side)) * 0.8;
  from.connect(dull).connect(gain).connect(pan).connect(busInput);
  from.start(ctx.currentTime + away / RUNS);
  from.onended = () => { pan.disconnect(); };
}
