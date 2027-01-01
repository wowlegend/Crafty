// countryAir.ts: every kind of land has its own air. A swamp lies in gold-green vapour under an open sky, a savanna in honey, a snowfield is glass; a player who
// has been there once knows by the light alone where they are. Laid over the hour's own light (render/colourScript.ts), the sky's low bands
// (render/skyDriver.ts) and the air over the land (render/air.ts), and eased in as the player walks. Pure but for `countryNow`.
import type { Color } from 'three';
import type { BiomeName } from '../world/biomeTable.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import type { SkyFrame } from './mood.ts';
import { skyWeather } from './skyWeather.ts';

type Tint = readonly [r: number, g: number, b: number];
export interface CountryAir {
  /** What the sun's light and the sky's fill are multiplied by. */
  light: Tint; fill: Tint;
  /** The colour the distance and the foot of the sky go toward, at their own brightness, and how far, 0 to 1. */
  haze: Tint; much: number;
  /** How high up the sky that goes: 0 its foot alone, 1 all of it. */
  sky: number;
  /** The share of the light lost in each metre, beyond what the hour takes. */
  thick: number;
  /** Mist on the ground, as a share of the thickest there is (render/air.ts MIST_FULL): it lies on the land the player stands on. */
  mist: number;
  /** How closed its sky is, and how wet its ground however fair the day, 0 to 1. */
  deck: number; wet: number;
  /** Laid on the grade. */
  colour: number;
  /** What lives in it on a fair day (render/airNode.ts), 0 to 1: butterflies, will-o'-the-wisps, ice in the light, sand that runs along the ground. */
  wings: number; wisps: number; glint: number; skim: number;
}
const PLAIN: CountryAir = { light: [1, 1, 1], fill: [1, 1, 1], haze: [1, 1, 1], much: 0, sky: 0.3, thick: 0, mist: 0, deck: 0, wet: 0, colour: 0, wings: 0, wisps: 0, glint: 0, skim: 0 };
const air = (of: Partial<CountryAir>): CountryAir => ({ ...PLAIN, ...of });

/** A land by its climate, or open water: a lake among jungles has the jungle's climate and none of its breath, and what stands beyond it is seen across it. */
export type Country = BiomeName | 'sea';
/** Over the floor of the mirror land (world/law.ts) it is open water's, a hand deep as that lies, or a swamp's vapour would hide the half of the sky under one's feet. */
export const countryAt = ({ biome, groundY }: { biome: BiomeName; groundY: number }, mirror = false): Country => (groundY < SEA_LEVEL - (mirror ? 0.3 : biome === 'swamp' ? 5 : 2) ? 'sea' : biome);

export const COUNTRY_AIR: Readonly<Record<Country, CountryAir>> = {
  sea: air({}),
  plains: air({ wings: 0.5 }),
  meadow: air({ light: [1.03, 1, 0.95], wings: 1 }),
  forest: air({ light: [1.05, 1, 0.88], fill: [0.94, 1.04, 0.95], haze: [0.9, 1.05, 0.8], much: 0.55, thick: 0.0016, mist: 0.5, wings: 0.3 }),
  taiga: air({ light: [0.98, 1, 1.03], fill: [0.93, 1, 1.07], haze: [0.8, 1.01, 1.16], much: 0.6, thick: 0.0014, mist: 0.6 }),
  snow: air({ light: [0.99, 1, 1.03], fill: [0.92, 1, 1.09], haze: [0.86, 1.01, 1.12], much: 0.6, glint: 1 }),
  jungle: air({ light: [1.04, 1.02, 0.86], fill: [0.86, 1.06, 0.92], haze: [0.78, 1.08, 0.86], much: 0.8, sky: 0.6, thick: 0.0045, mist: 1.4, wet: 0.35, wings: 0.8 }),
  swamp: air({ light: [1.06, 0.98, 0.66], fill: [0.8, 1, 0.8], haze: [1.3, 1.14, 0.62], much: 0.92, sky: 0.6, thick: 0.011, mist: 2.8, deck: 0.1, wet: 0.8, colour: 0.07, wisps: 1 }),
  savanna: air({ light: [1.09, 0.99, 0.78], fill: [1.05, 0.99, 0.9], haze: [1.3, 0.98, 0.58], much: 0.8, sky: 0.5, thick: 0.0016 }),
  desert: air({ light: [1.1, 1.02, 0.86], fill: [1.24, 1, 0.78], haze: [1.24, 1, 0.68], much: 0.7, sky: 0.35, thick: 0.0009, skim: 1 }),
  mesa: air({ light: [1.12, 0.97, 0.8], fill: [1.32, 0.98, 0.78], haze: [1.42, 0.93, 0.62], much: 0.85, sky: 0.5, thick: 0.0014, skim: 0.6 }),
};

/** The air where the player stands, live. `floor` is the height of the land there, and `valley` of the lowest round about. */
export const countryNow = { light: [1, 1, 1], fill: [1, 1, 1], haze: [1, 1, 1], much: 0, sky: 0, thick: 0, mist: 0, deck: 0, wet: 0, colour: 0, wings: 0, wisps: 0, glint: 0, skim: 0, floor: 0, valley: 0 };
/** Seconds in which it goes two thirds of the way to a new country's. */
const EASE_S = 5;

/** One step toward the mean of the countries round the player. */
export function breathe(biomes: readonly Country[], ground: number, valley: number, delta: number, out = countryNow) {
  const k = delta === Infinity ? 1 : 1 - Math.exp(-delta / EASE_S), n = biomes.length;
  for (const f of ['light', 'fill', 'haze'] as const) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (const b of biomes) sum += COUNTRY_AIR[b][f][c]!;
    out[f][c]! += (sum / n - out[f][c]!) * k;
  }
  for (const f of ['much', 'sky', 'thick', 'mist', 'deck', 'wet', 'colour', 'wings', 'wisps', 'glint', 'skim'] as const) {
    let sum = 0;
    for (const b of biomes) sum += COUNTRY_AIR[b][f];
    out[f] += (sum / n - out[f]) * k;
  }
  out.floor += (ground - out.floor) * k; out.valley += (valley - out.valley) * k;
}

/** `c` toward the country's haze, `share` of the way it goes there, at the brightness it had. */
export function hazed(c: Color, share = 1, a: Pick<CountryAir, 'much'> & { haze: ArrayLike<number> } = countryNow) {
  const k = a.much * share, y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.r += (a.haze[0]! * y - c.r) * k; c.g += (a.haze[1]! * y - c.g) * k; c.b += (a.haze[2]! * y - c.b) * k;
  return c;
}
/** `c` in the country's own light. */
export const litBy = (c: Color, by: ArrayLike<number>, share = 1) => { c.r *= 1 + (by[0]! - 1) * share; c.g *= 1 + (by[1]! - 1) * share; c.b *= 1 + (by[2]! - 1) * share; return c; };
const SAND = { much: 1, haze: [1.43, 0.935, 0.4] };
/** How much of it an hour shows: moonlight keeps to its own silver and blue, and a red moon to its red. */
export const shownAt = (daylight: number, blood = 0) => (0.3 + 0.7 * daylight) * (1 - blood);
/** The hour's frame as it is in the country the player stands in; `boss` is how far a boss's sky has taken it. */
export function inCountry(m: SkyFrame, boss = 0, a = countryNow) {
  const k = shownAt(m.daylight, m.blood) * (1 - boss);
  litBy(m.keyColor, a.light, k); litBy(m.sunColor, a.light, k); litBy(m.hemiSky, a.fill, k); litBy(m.ambient, a.fill, k);
  hazed(m.skyHorizon, k, a); hazed(m.fog, k, a); hazed(m.skyMid, a.sky * k, a); hazed(m.skyTop, a.sky * a.sky * 0.7 * k, a);
  m.grade.saturation += a.colour * k;
  // Blown sand is its own colour, whatever the land's: the light of a dust storm is amber from end to end, and nothing under it is blue.
  const d = skyWeather.dust * (1 - boss) * (1 - m.blood);
  if (d > 0.001) {
    hazed(m.skyHorizon, d * 0.9, SAND); hazed(m.fog, d * 0.9, SAND); hazed(m.skyMid, d * 0.86, SAND); hazed(m.skyTop, d * 0.8, SAND);
    hazed(m.hemiSky, d * 0.65, SAND); hazed(m.ambient, d * 0.65, SAND); hazed(m.keyColor, d * 0.4, SAND);
    m.grade.saturation += 0.1 * d;
  }
  return m;
}
