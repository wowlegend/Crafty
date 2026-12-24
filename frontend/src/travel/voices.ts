// voices.ts: the kite's and the hook's own sounds.
import { noise, synth } from '../audio/synth.ts';

/** Noise shaped by `shape`: at `t` seconds how much of it is let through and how loud, and what is laid under it. */
const cloth = (seconds: number, shape: (t: number) => { cut: number; loud: number; thump: number }) => (ctx: BaseAudioContext) => {
  let low = 0;
  return synth(ctx, seconds, (t) => { const { cut, loud, thump } = shape(t); low += (noise() - low) * cut; return low * loud + thump; });
};

export const TRAVEL_VOICES = {
  // A great soft drum with a skin that sings: down as it gives, up as it throws, and a puff of spores after.
  capSpring: (ctx: BaseAudioContext) => {
    let p = 0;
    return cloth(0.75, (t) => {
      p += (2 * Math.PI * (t < 0.06 ? 150 - 900 * t : 96 + 210 * (1 - Math.exp(-(t - 0.06) * 9)) + 9 * Math.sin(t * 74) * Math.exp(-t * 5))) / ctx.sampleRate;
      return { cut: 0.22, loud: 0.3 * Math.exp(-(((t - 0.09) / 0.05) ** 2)) + 0.05 * Math.exp(-t * 6), thump: (Math.sin(p) + 0.28 * Math.sin(2 * p)) * 0.62 * Math.min(1, t * 90) * Math.exp(-t * 6.2) };
    })(ctx);
  },
  // Cloth catching the wind: a soft rush, a taut snap with a low thump under it, two flutters after.
  kiteOpen: cloth(0.7, (t) => {
    const snap = Math.exp(-Math.pow((t - 0.11) / 0.022, 2)), rush = Math.exp(-Math.pow((t - 0.08) / 0.07, 2));
    const flutter = t > 0.16 ? Math.max(0, Math.sin((t - 0.16) * 62)) * Math.exp(-(t - 0.16) * 8) : 0;
    const k = Math.max(0, t - 0.1);
    return { cut: 0.12 + 0.5 * snap, loud: 0.55 * rush + 1.1 * snap + 0.5 * flutter, thump: 0.5 * Math.sin(2 * Math.PI * (72 - 60 * k) * k) * Math.exp(-k * 13) };
  }),
  // The folds running together: three quick soft slaps, falling.
  kiteFold: cloth(0.34, (t) => {
    let slaps = 0;
    for (const [at, w] of [[0.03, 1], [0.1, 0.7], [0.18, 0.45]] as const) slaps += w * Math.exp(-Math.pow((t - at) / 0.016, 2));
    return { cut: 0.3 - 0.5 * t, loud: 0.8 * slaps, thump: 0 };
  }),
  // The line running out: a whip of air, rising, with the reel's quick ticks under it.
  hookShot: cloth(0.42, (t) => {
    const whip = Math.exp(-Math.pow((t - 0.05) / 0.035, 2)), run = t > 0.05 ? Math.exp(-(t - 0.05) * 9) : 0;
    const tick = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (46 - 40 * t) * t)), 12);
    return { cut: 0.25 + 0.6 * whip, loud: 0.9 * whip + run * (0.18 + 0.5 * tick), thump: 0 };
  }),
  // The claw taking hold: a hard knock into stone, a short ring of iron, the line drawn taut.
  hookBite: cloth(0.5, (t) => {
    const knock = Math.exp(-t * 70), ring = Math.exp(-t * 14), taut = t > 0.05 ? Math.exp(-(t - 0.05) * 16) : 0;
    const iron = 0.16 * ring * (Math.sin(2 * Math.PI * 1310 * t) + 0.6 * Math.sin(2 * Math.PI * 2087 * t) + 0.35 * Math.sin(2 * Math.PI * 3221 * t));
    return { cut: 0.55, loud: 1.1 * knock, thump: 0.6 * Math.sin(2 * Math.PI * 105 * t) * Math.exp(-t * 26) + iron + 0.22 * taut * Math.sin(2 * Math.PI * (150 + 420 * t) * t) };
  }),
  // Nothing in reach: the reel clicks twice and stays shut.
  hookMiss: cloth(0.16, (t) => ({ cut: 0.6, loud: 0.7 * (Math.exp(-Math.pow((t - 0.012) / 0.005, 2)) + 0.6 * Math.exp(-Math.pow((t - 0.075) / 0.005, 2))), thump: 0 })),
  // The line let go: a soft pluck and the air closing behind it.
  hookLoose: cloth(0.3, (t) => ({ cut: 0.22, loud: 0.45 * Math.exp(-Math.pow((t - 0.05) / 0.05, 2)), thump: 0.35 * Math.sin(2 * Math.PI * (260 - 300 * t) * t) * Math.exp(-t * 20) })),
};
