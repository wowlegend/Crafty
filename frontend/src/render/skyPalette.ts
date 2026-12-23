// The sky's own colours by the hour, over the three the colour script gives (zenith, middle, horizon): the bands low in
// the sky on the sun's side and away from it, the light and the shade on the clouds, and the halo round the sun. PURE.
// Keyed on the sun's height as the script is, with one key more, at the moment the sun is on the horizon, because that is
// when a sky is reddest and the script's neighbours are gold and violet.
import * as THREE from 'three';
import { solarPhase } from './colourScript.ts';

// near: the sun's side, from the horizon up; far: the side away from it, above the horizon. `sunlit` and `shade` are the
// two lights on a cloud, `halo` the glow round the sun, each with a gain; `ember` is the fire the boss's clouds are lit by from under the horizon.
type Lit = readonly [hex: string, gain: number];
const AUTHORED = {
  night: {
    near: ['#34406E', '#2A3A70', '#1C2A5C'], far: ['#2A3A70', '#1C2A5C'],
    sunlit: ['#9DB4EC', 0.26], shade: ['#22305E', 0.55], halo: ['#000000', 0],
  },
  blue: {
    near: ['#8E7CB8', '#6E6CB4', '#4458A0'], far: ['#5C68AC', '#3C4E94'],
    sunlit: ['#A78FC4', 0.34], shade: ['#3A4684', 0.62], halo: ['#C08CB0', 0.10],
  },
  glow: {
    near: ['#FF9A5C', '#F47F78', '#A86CA8'], far: ['#C88CB4', '#7C78B8'],
    sunlit: ['#FF8A66', 0.8], shade: ['#6C5C9C', 0.62], halo: ['#FF8848', 0.75],
  },
  golden: {
    near: ['#FFD08A', '#FFB488', '#D8A4BC'], far: ['#E8B4C0', '#A4A8D8'],
    sunlit: ['#FFD6A0', 0.88], shade: ['#9088C0', 0.74], halo: ['#FFC070', 0.9],
  },
  late: {
    near: ['#F4E4C4', '#C8D8E8', '#8CBCEC'], far: ['#C4DCF0', '#84B4EA'],
    sunlit: ['#FFF1D8', 0.8], shade: ['#A0AEDE', 0.86], halo: ['#FFE6B8', 0.45],
  },
  day: {
    near: ['#E4F0F2', '#A8D8F0', '#5CB0EC'], far: ['#A4D4F0', '#58A8EA'],
    sunlit: ['#FFFBF2', 0.86], shade: ['#AEBCE8', 0.95], halo: ['#FFF4DC', 0.3],
  },
} satisfies Record<string, { near: readonly [string, string, string]; far: readonly [string, string]; sunlit: Lit; shade: Lit; halo: Lit }>;
type SkyKey = keyof typeof AUTHORED;

const parse = (hex: string) => new THREE.Color(hex);
/** A colour and how much brighter it is. */
const lit = ([hex, gain]: Lit) => parse(hex).multiplyScalar(gain);
const KEYS = Object.fromEntries(Object.entries(AUTHORED).map(([name, k]) => [name, {
  near0: parse(k.near[0]), near1: parse(k.near[1]), near2: parse(k.near[2]), far1: parse(k.far[0]), far2: parse(k.far[1]),
  sunlit: lit(k.sunlit), shade: lit(k.shade), halo: lit(k.halo), ember: parse('#000000'),
}])) as Record<SkyKey, SkyPalette>;
/** The boss's sky: violet-black above, an ember break under the wheel of cloud. */
const BOSS = {
  near0: lit(['#FF5A2A', 1.7]), near1: lit(['#D8383C', 1.05]), near2: lit(['#7A2C5C', 0.8]), far1: lit(['#C03440', 0.95]), far2: lit(['#5C2858', 0.75]),
  sunlit: lit(['#C08CE0', 0.62]), shade: lit(['#6C4C90', 0.8]), halo: parse('#000000'), ember: lit(['#FF4A20', 1.1]),
};
/** A blood moon's night, at the keys it is up for: embers low down, plum above, and the red moon on the clouds. */
const BLOOD: Partial<Record<SkyKey, SkyPalette>> = {
  night: {
    near0: parse('#56161C'), near1: parse('#3E1220'), near2: parse('#230D1C'), far1: parse('#3E1220'), far2: parse('#230D1C'),
    sunlit: lit(['#FF5A44', 0.34]), shade: lit(['#3C1C38', 0.5]), halo: parse('#000000'), ember: parse('#000000'),
  },
  blue: {
    near0: parse('#B03A30'), near1: parse('#7A2A3A'), near2: parse('#3E1830'), far1: parse('#6A2438'), far2: parse('#34162E'),
    sunlit: lit(['#FF6A4C', 0.44]), shade: lit(['#4A2444', 0.55]), halo: lit(['#C04A38', 0.1]), ember: parse('#000000'),
  },
  glow: {
    near0: parse('#FF7444'), near1: parse('#D0504C'), near2: parse('#7C3C6C'), far1: parse('#8C4460'), far2: parse('#4C3468'),
    sunlit: lit(['#FF7450', 0.8]), shade: lit(['#6C3C64', 0.6]), halo: lit(['#FF6A38', 0.75]), ember: parse('#000000'),
  },
};
export type SkyPalette = Record<keyof typeof BOSS, THREE.Color>;
const FIELDS = Object.keys(BOSS) as readonly (keyof SkyPalette)[];

/** Where each key sits on the sun's height. */
const AT: readonly (readonly [key: SkyKey, s: number])[] = [['night', -0.42], ['blue', -0.17], ['glow', -0.015], ['golden', 0.11], ['late', 0.26], ['day', 0.5]];

const _lo = new THREE.Color(), _hi = new THREE.Color();

export function makeSkyPalette() {
  return Object.fromEntries(FIELDS.map((f) => [f, new THREE.Color()])) as SkyPalette;
}

const greyed = (c: THREE.Color, a: number, tone: number) => {
  const y = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * tone;
  c.r += (y * 0.93 - c.r) * a; c.g += (y * 0.98 - c.g) * a; c.b += (y * 1.1 - c.b) * a;
};

/**
 * The palette at cycle fraction `f` under a sky `exposure`, written into `out`. `grey` (0..1) is how far cloud has closed
 * over it, `boss` (0..1) how far the boss's sky has taken it, and `blood` (0..1) how much of a blood moon's night it is.
 */
export function sampleSkyPalette(f: unknown, { exposure = 1, grey = 0, boss = 0, blood = 0 } = {}, out = makeSkyPalette()) {
  const { s } = solarPhase(f);
  let i = 0;
  while (i < AT.length - 2 && s > AT[i + 1][1]) i++;
  const [lo, sLo] = AT[i];
  const [hi, sHi] = AT[i + 1];
  const t = Math.min(1, Math.max(0, (s - sLo) / (sHi - sLo)));
  for (const k of FIELDS) {
    if (blood > 0) out[k].lerpColors(_lo.copy(KEYS[lo][k]).lerp((BLOOD[lo] ?? KEYS[lo])[k], blood), _hi.copy(KEYS[hi][k]).lerp((BLOOD[hi] ?? KEYS[hi])[k], blood), t);
    else out[k].lerpColors(KEYS[lo][k], KEYS[hi][k], t);
    out[k].multiplyScalar(exposure);
    greyed(out[k], grey * 0.8, k === 'sunlit' ? 0.62 : 0.86);
    out[k].lerp(BOSS[k], boss);
  }
  return out;
}
