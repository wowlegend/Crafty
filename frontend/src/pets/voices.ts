// voices.ts: the village's small animals, synth, added to the bank with the missions' chunk. Each is short: they are heard often.
import { limitPeak } from '../audio/headroom.ts';

const TAU = 2 * Math.PI;
/** A throat: a note that slides, thick with overtones, through one formant or two. `at` gives its pitch and loudness at `t` seconds. */
function voice(ctx: BaseAudioContext, seconds: number, at: (t: number) => { f: number; a: number; rough?: number }, formants: readonly (readonly [f: number, wide: number, gain: number])[], peak: number) {
  if (!ctx) return null;
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  const states = formants.map(([f, wide, gain]) => { const r = Math.exp((-Math.PI * wide) / rate); return { a: 2 * r * Math.cos((TAU * f) / rate), b: -r * r, g: gain * (1 - r), y1: 0, y2: 0 }; });
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, { f, a, rough = 0.1 } = at(t);
    ph = (ph + f / rate) % 1;
    const source = ((1 - 2 * ph) * (1 - rough) + (Math.random() * 2 - 1) * rough) * a;
    let v = 0;
    for (const s of states) { const y = source * s.g + s.a * s.y1 + s.b * s.y2; s.y2 = s.y1; s.y1 = y; v += y; }
    d[i] = v * Math.min(1, (seconds - t) * 60);
  }
  limitPeak(d, peak);
  return buffer;
}
const bump = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2));
/** One "bok" of a hen from `t0`: it jumps up and falls shut. */
const bok = (t: number, t0: number, long: number) => { const k = (t - t0) / long; return k < 0 || k > 1 ? 0 : Math.min(1, k * 9) * (1 - k) ** 1.3; };

export const ANIMAL_VOICES = {
  // Two or three low words to herself.
  henCluck: (ctx: BaseAudioContext) => voice(ctx, 0.62, (t) => { const a = bok(t, 0, 0.12), b = bok(t, 0.21, 0.1), c = bok(t, 0.4, 0.15); return { f: 330 + 150 * a + 110 * b + 190 * c, a: a * 0.7 + b * 0.5 + c, rough: 0.16 }; },
    [[950, 260, 1], [2100, 420, 0.5]], 0.42),
  // "Bu-GAWK": what she thinks of being run at.
  henSquawk: (ctx: BaseAudioContext) => voice(ctx, 0.78, (t) => { const a = bok(t, 0, 0.09), b = bok(t, 0.13, 0.5); return { f: 420 + 90 * a + 620 * bump(t, 0.27, 0.13) + 26 * Math.sin(TAU * 31 * t), a: 0.6 * a + b, rough: 0.26 }; },
    [[1250, 300, 1], [2700, 500, 0.8]], 0.6),
  // A fence rail on a barrel: a short dry note of two staves, and the hollow under it.
  railKnock: (ctx: BaseAudioContext) => voice(ctx, 0.2, (t) => ({ f: 118 - 40 * t, a: Math.exp(-t * 34), rough: 0.55 }), [[410, 70, 1], [980, 140, 0.5], [165, 40, 0.9]], 0.5),
  catMew: (ctx: BaseAudioContext) => voice(ctx, 0.62, (t) => { const k = t / 0.62; return { f: 520 + 260 * Math.sin(Math.PI * Math.min(1, k * 1.25)) - 90 * k, a: Math.sin(Math.PI * k) ** 0.7, rough: 0.03 }; },
    [[1100, 180, 1], [2300, 300, 0.4]], 0.42),
  // In and out on a breath, some twenty-five beats a second.
  catPurr: (ctx: BaseAudioContext) => voice(ctx, 2.7, (t) => { const breath = Math.abs(Math.sin((Math.PI * t) / 0.9)) ** 0.5, beat = 0.5 + 0.5 * Math.sin(TAU * 25.5 * t); return { f: 51 + 5 * Math.sin((TAU * t) / 1.8), a: breath * beat ** 3 * Math.min(1, t * 5) * Math.min(1, (2.7 - t) * 3), rough: 0.5 }; },
    [[210, 160, 1], [520, 260, 0.35]], 0.5),
};
