// voices.js: the kite's own sounds, synthesized (audio/synthVoices.js's way), added to the bank by the rig's chunk.
import { limitPeak } from '../audio/headroom.js';

function cloth(ctx, seconds, shape) {
  if (!ctx) return null;
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  let low = 0, body = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate;
    const white = Math.random() * 2 - 1;
    const { cut, loud, thump } = shape(t);
    low += (white - low) * cut;
    body = thump;
    d[i] = low * loud + body;
  }
  limitPeak(d, 0.9);
  return buffer;
}

export const TRAVEL_VOICES = {
  // Cloth catching the wind: a soft rush, a taut snap with a low thump under it, two flutters after.
  kiteOpen: (ctx) => cloth(ctx, 0.7, (t) => {
    const snap = Math.exp(-Math.pow((t - 0.11) / 0.022, 2)), rush = Math.exp(-Math.pow((t - 0.08) / 0.07, 2));
    const flutter = t > 0.16 ? Math.max(0, Math.sin((t - 0.16) * 62)) * Math.exp(-(t - 0.16) * 8) : 0;
    const k = Math.max(0, t - 0.1);
    return { cut: 0.12 + 0.5 * snap, loud: 0.55 * rush + 1.1 * snap + 0.5 * flutter, thump: 0.5 * Math.sin(2 * Math.PI * (72 - 60 * k) * k) * Math.exp(-k * 13) };
  }),
  // The folds running together: three quick soft slaps, falling.
  kiteFold: (ctx) => cloth(ctx, 0.34, (t) => {
    let slaps = 0;
    for (const [at, w] of [[0.03, 1], [0.1, 0.7], [0.18, 0.45]]) slaps += w * Math.exp(-Math.pow((t - at) / 0.016, 2));
    return { cut: 0.3 - 0.5 * t, loud: 0.8 * slaps, thump: 0 };
  }),
};
