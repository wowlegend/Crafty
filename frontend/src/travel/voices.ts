// voices.js: the kite's and the hook's own sounds, synthesized (audio/synthVoices.js's way), added to the bank by the rig's chunk.
import { limitPeak } from '../audio/headroom.ts';

/** At `t` seconds: how much of the noise is let through and how loud, and what is laid under it. */
type Shape = (t: number) => { cut: number; loud: number; thump: number };

function cloth(ctx: BaseAudioContext, seconds: number, shape: Shape) {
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
  // A great soft drum with a skin that sings: down as it gives, up as it throws, and a puff of spores after.
  capSpring: (ctx: BaseAudioContext) => {
    let p = 0;
    return cloth(ctx, 0.75, (t) => {
      p += (2 * Math.PI * (t < 0.06 ? 150 - 900 * t : 96 + 210 * (1 - Math.exp(-(t - 0.06) * 9)) + 9 * Math.sin(t * 74) * Math.exp(-t * 5))) / ctx.sampleRate;
      return { cut: 0.22, loud: 0.3 * Math.exp(-(((t - 0.09) / 0.05) ** 2)) + 0.05 * Math.exp(-t * 6), thump: (Math.sin(p) + 0.28 * Math.sin(2 * p)) * 0.62 * Math.min(1, t * 90) * Math.exp(-t * 6.2) };
    });
  },
  // Cloth catching the wind: a soft rush, a taut snap with a low thump under it, two flutters after.
  kiteOpen: (ctx: BaseAudioContext) => cloth(ctx, 0.7, (t) => {
    const snap = Math.exp(-Math.pow((t - 0.11) / 0.022, 2)), rush = Math.exp(-Math.pow((t - 0.08) / 0.07, 2));
    const flutter = t > 0.16 ? Math.max(0, Math.sin((t - 0.16) * 62)) * Math.exp(-(t - 0.16) * 8) : 0;
    const k = Math.max(0, t - 0.1);
    return { cut: 0.12 + 0.5 * snap, loud: 0.55 * rush + 1.1 * snap + 0.5 * flutter, thump: 0.5 * Math.sin(2 * Math.PI * (72 - 60 * k) * k) * Math.exp(-k * 13) };
  }),
  // The folds running together: three quick soft slaps, falling.
  kiteFold: (ctx: BaseAudioContext) => cloth(ctx, 0.34, (t) => {
    let slaps = 0;
    for (const [at, w] of [[0.03, 1], [0.1, 0.7], [0.18, 0.45]] as const) slaps += w * Math.exp(-Math.pow((t - at) / 0.016, 2));
    return { cut: 0.3 - 0.5 * t, loud: 0.8 * slaps, thump: 0 };
  }),
  // The line running out: a whip of air, rising, with the reel's quick ticks under it.
  hookShot: (ctx: BaseAudioContext) => cloth(ctx, 0.42, (t) => {
    const whip = Math.exp(-Math.pow((t - 0.05) / 0.035, 2)), run = t > 0.05 ? Math.exp(-(t - 0.05) * 9) : 0;
    const tick = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (46 - 40 * t) * t)), 12);
    return { cut: 0.25 + 0.6 * whip, loud: 0.9 * whip + run * (0.18 + 0.5 * tick), thump: 0 };
  }),
  // The claw taking hold: a hard knock into stone, a short ring of iron, the line drawn taut.
  hookBite: (ctx: BaseAudioContext) => cloth(ctx, 0.5, (t) => {
    const knock = Math.exp(-t * 70), ring = Math.exp(-t * 14), taut = t > 0.05 ? Math.exp(-(t - 0.05) * 16) : 0;
    const iron = 0.16 * ring * (Math.sin(2 * Math.PI * 1310 * t) + 0.6 * Math.sin(2 * Math.PI * 2087 * t) + 0.35 * Math.sin(2 * Math.PI * 3221 * t));
    return { cut: 0.55, loud: 1.1 * knock, thump: 0.6 * Math.sin(2 * Math.PI * 105 * t) * Math.exp(-t * 26) + iron + 0.22 * taut * Math.sin(2 * Math.PI * (150 + 420 * t) * t) };
  }),
  // Nothing in reach: the reel clicks twice and stays shut.
  hookMiss: (ctx: BaseAudioContext) => cloth(ctx, 0.16, (t) => ({ cut: 0.6, loud: 0.7 * (Math.exp(-Math.pow((t - 0.012) / 0.005, 2)) + 0.6 * Math.exp(-Math.pow((t - 0.075) / 0.005, 2))), thump: 0 })),
  // The line let go: a soft pluck and the air closing behind it.
  hookLoose: (ctx: BaseAudioContext) => cloth(ctx, 0.3, (t) => ({ cut: 0.22, loud: 0.45 * Math.exp(-Math.pow((t - 0.05) / 0.05, 2)), thump: 0.35 * Math.sin(2 * Math.PI * (260 - 300 * t) * t) * Math.exp(-t * 20) })),
};
