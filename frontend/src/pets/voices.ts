// voices.ts: the village's small animals and its people's work, synth, added to the bank with the missions' chunk. Each is short: they are heard often.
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
/** Struck metal: each partial [pitch, share, how fast it dies]. */
function rings(ctx: BaseAudioContext, seconds: number, partials: readonly (readonly [f: number, a: number, dies: number])[], peak: number) {
  if (!ctx) return null;
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = (Math.random() * 2 - 1) * 0.8 * Math.exp(-t * 420);
    for (const [f, a, dies] of partials) v += a * Math.sin(TAU * f * t) * Math.exp(-t * dies);
    d[i] = v * Math.min(1, (seconds - t) * 30);
  }
  limitPeak(d, peak);
  return buffer;
}
/** A whistle through (seconds, pitch, loudness) points, with some breath in it. */
function whistle(ctx: BaseAudioContext, seconds: number, keys: readonly (readonly [t: number, f: number, a: number])[], peak: number) {
  if (!ctx) return null;
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  let ph = 0, k = 0, breath = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    while (k < keys.length - 2 && keys[k + 1][0] < t) k++;
    const [t0, f0, a0] = keys[k], [t1, f1, a1] = keys[k + 1], x = Math.min(1, (t - t0) / (t1 - t0)), u = x * x * (3 - 2 * x), a = a0 + (a1 - a0) * u;
    ph += (TAU * (f0 + (f1 - f0) * u)) / rate;
    breath += 0.35 * ((Math.random() * 2 - 1) - breath);
    d[i] = a * (Math.sin(ph) + 0.12 * Math.sin(2 * ph) + 0.16 * breath);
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
  // Mara's hammer: the ring of an anvil, whose partials lie nowhere near a chord, and the dull blow itself.
  anvilRing: (ctx: BaseAudioContext) => rings(ctx, 1.1, [[1870, 1, 5.5], [2790, 0.7, 7], [4310, 0.45, 10], [5930, 0.25, 15], [640, 0.5, 26]], 0.3),
  // Fern's mallet: wood on wood, with no ring in it.
  malletKnock: (ctx: BaseAudioContext) => voice(ctx, 0.16, (t) => ({ f: 170 - 90 * t, a: Math.exp(-t * 46), rough: 0.35 }), [[560, 90, 1], [1240, 180, 0.4], [230, 60, 0.8]], 0.42),
  // A child who cannot keep it in: five short breaths, each a little lower, through her nose and then not.
  giggle: (ctx: BaseAudioContext) => voice(ctx, 0.95, (t) => { const k = Math.min(4, Math.floor(t / 0.17)), u = t - k * 0.17, a = Math.min(1, u * 40) * Math.exp(-u * 17) * [0.45, 0.8, 1, 0.8, 0.5][k]; return { f: 560 - 26 * k + 190 * Math.exp(-u * 26) + 60 * Math.sin(k * 2.1), a, rough: 0.12 + 0.3 * Math.exp(-u * 60) }; },
    [[880, 190, 1], [2500, 420, 0.55], [3700, 600, 0.25]], 0.4),
  // Two old hands: a burst of air between the palms and its short tail.
  clap: (ctx: BaseAudioContext) => voice(ctx, 0.11, (t) => ({ f: 240, a: Math.exp(-t * 95) + 0.35 * Math.exp(-(((t - 0.012) / 0.005) ** 2)), rough: 0.97 }), [[1150, 520, 1], [2300, 900, 0.7], [620, 260, 0.5]], 0.34),
  // Odo calls them in: two notes through his fingers, the second held and let fall.
  whistleHome: (ctx: BaseAudioContext) => whistle(ctx, 1.35, [[0, 1500, 0], [0.05, 1720, 1], [0.24, 2260, 1], [0.3, 2300, 0], [0.42, 2050, 0], [0.48, 2330, 1], [0.9, 2280, 0.9], [1.2, 1650, 0.35], [1.35, 1500, 0]], 0.34),
  // A young throat asking: two quick notes up, and a third that wonders.
  littleChirp: (ctx: BaseAudioContext) => whistle(ctx, 0.52, [[0, 1250, 0], [0.03, 1500, 1], [0.1, 1980, 0.8], [0.13, 1900, 0], [0.18, 1650, 0], [0.21, 1800, 1], [0.3, 2350, 0.8], [0.34, 2300, 0], [0.38, 2100, 0.35], [0.5, 2650, 0]], 0.3),
  // Glad to be chosen: a trill that tumbles upward.
  littleGlad: (ctx: BaseAudioContext) => whistle(ctx, 1.05, [[0, 1300, 0], [0.04, 1700, 1], [0.12, 1450, 0.7], [0.2, 1950, 1], [0.28, 1650, 0.7], [0.36, 2200, 1], [0.44, 1850, 0.7], [0.54, 2500, 1], [0.8, 2750, 0.7], [1.03, 2200, 0]], 0.34),
  catMew: (ctx: BaseAudioContext) => voice(ctx, 0.62, (t) => { const k = t / 0.62; return { f: 520 + 260 * Math.sin(Math.PI * Math.min(1, k * 1.25)) - 90 * k, a: Math.sin(Math.PI * k) ** 0.7, rough: 0.03 }; },
    [[1100, 180, 1], [2300, 300, 0.4]], 0.42),
  // In and out on a breath, some twenty-five beats a second.
  catPurr: (ctx: BaseAudioContext) => voice(ctx, 2.7, (t) => { const breath = Math.abs(Math.sin((Math.PI * t) / 0.9)) ** 0.5, beat = 0.5 + 0.5 * Math.sin(TAU * 25.5 * t); return { f: 51 + 5 * Math.sin((TAU * t) / 1.8), a: breath * beat ** 3 * Math.min(1, t * 5) * Math.min(1, (2.7 - t) * 3), rough: 0.5 }; },
    [[210, 160, 1], [520, 260, 0.35]], 0.5),
};
