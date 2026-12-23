// The weather's plan: what the sky does at a moment of world time, for a world's seed. PURE, so the same world has the
// same weather on the same day, a save comes back to the weather it left, and a test can ask for any day.
//
// Each day draws one plan: most are fair, a grey or wet one is followed by a kind one, and a plan is a few long spells
// that ease into each other over a minute or so. The first day of a world is always fair (the First Night is clear), and
// the second always brings an afternoon thunderstorm with a rainbow behind it.
import { CYCLE_UNITS } from './dayNight.ts';
import type { BiomeName } from '../world/biomeTable.ts';

/** What each kind of weather is. `storm` is how far the sky closes and the wind rises (the mood boost); the rest are the
 *  sky's own: cloud `cover` over the field's own (+ grows it), `deck` a closed grey layer, `anvil` thunderheads. */
interface Sky { storm: number; cover: number; deck: number; anvil: number; cirrus: number; rain: number; fog: number; rainbow: number; lightning: number }
export const WEATHER = {
  clear: { storm: 0, cover: -0.42, deck: 0, anvil: 0, cirrus: 0.35, rain: 0, fog: 0, rainbow: 0, lightning: 0 },
  fair: { storm: 0, cover: -0.24, deck: 0, anvil: 0, cirrus: 0.6, rain: 0, fog: 0, rainbow: 0, lightning: 0 },
  breezy: { storm: 0.12, cover: -0.06, deck: 0, anvil: 0, cirrus: 0.4, rain: 0, fog: 0, rainbow: 0, lightning: 0 },
  overcast: { storm: 0.4, cover: 0.14, deck: 0.9, anvil: 0, cirrus: 0, rain: 0, fog: 0.05, rainbow: 0, lightning: 0 },
  rain: { storm: 0.6, cover: 0.18, deck: 1, anvil: 0, cirrus: 0, rain: 0.55, fog: 0.12, rainbow: 0, lightning: 0 },
  storm: { storm: 0.9, cover: 0.3, deck: 0.75, anvil: 1, cirrus: 0, rain: 1, fog: 0.1, rainbow: 0, lightning: 1 },
  fog: { storm: 0.1, cover: -0.35, deck: 0, anvil: 0, cirrus: 0.5, rain: 0, fog: 1, rainbow: 0, lightning: 0 },
  clearing: { storm: 0.08, cover: -0.08, deck: 0, anvil: 0, cirrus: 0.7, rain: 0.04, fog: 0.04, rainbow: 1, lightning: 0 },
} satisfies Record<string, Sky>;
export type WeatherKind = keyof typeof WEATHER;
/** The weather now, and `kind`, the spell it is in or easing toward. */
export interface Weather extends Sky { kind: WeatherKind }
export const WEATHER_FIELDS = Object.keys(WEATHER.fair) as readonly (keyof Sky)[];

// A plan is spells as [the fraction of the day it starts at (0 dawn, 0.5 dusk), kind]. `foul` plans never come twice running.
interface Plan { readonly weight: number; readonly foul?: boolean; readonly spells: readonly (readonly [from: number, kind: WeatherKind])[] }
const DAYS = {
  fair: { weight: 30, spells: [[0, 'fair'], [0.52, 'clear']] },
  breezy: { weight: 20, spells: [[0, 'fair'], [0.14, 'breezy'], [0.42, 'fair'], [0.6, 'clear']] },
  misty: { weight: 12, spells: [[0, 'fair'], [0.6, 'clear'], [0.86, 'fog']] },
  thunder: { weight: 13, foul: true, spells: [[0, 'fair'], [0.1, 'breezy'], [0.2, 'storm'], [0.33, 'clearing'], [0.5, 'clear']] },
  wetMorning: { weight: 10, foul: true, spells: [[0, 'overcast'], [0.1, 'rain'], [0.26, 'clearing'], [0.4, 'fair'], [0.6, 'clear']] },
  grey: { weight: 8, foul: true, spells: [[0, 'fair'], [0.12, 'overcast'], [0.38, 'breezy'], [0.56, 'clear']] },
  nightStorm: { weight: 7, foul: true, spells: [[0, 'fair'], [0.3, 'breezy'], [0.52, 'overcast'], [0.62, 'storm'], [0.84, 'fair']] },
} satisfies Record<string, Plan>;
export type PlanName = keyof typeof DAYS;
export const PLANS: Readonly<Record<PlanName, Plan>> = DAYS;
const NAMES = Object.keys(PLANS) as PlanName[];
const TOTAL = NAMES.reduce((n, k) => n + PLANS[k].weight, 0);

/** How long one spell takes to become the next, as a fraction of a day (the best part of a minute). No
 *  spell in a plan is shorter, or the next would begin before it had come. */
export const EASE = 0.1;

const roll = (seed: number, day: number) => {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(day + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const drawn = (seed: number, day: number): PlanName => {
  let at = roll(seed, day) * TOTAL;
  for (const name of NAMES) { at -= PLANS[name].weight; if (at < 0) return name; }
  return 'fair';
};

/** The plan of a world's day (0 is its first). */
export function planFor(seed: number, day: number): PlanName {
  if (day <= 0) return 'fair';
  if (day === 1) return 'thunder';
  const name = drawn(seed, day);
  return PLANS[name].foul && (day === 2 || PLANS[drawn(seed, day - 1)].foul) ? 'breezy' : name;
}

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** The weather at `gameTime`, eased between spells, written into `out`. A clock that is no number reads as fair. */
export function weatherAt(gameTime: number, seed = 0, out: Partial<Weather> = {}): Weather {
  const t = Number.isFinite(gameTime) ? Math.max(0, gameTime) / CYCLE_UNITS : 0;
  const day = Math.floor(t);
  const f = t - day;
  const { spells } = PLANS[planFor(seed, day)];
  let i = spells.length - 1;
  while (i > 0 && spells[i][0] > f) i--;
  const [start, kind] = spells[i];
  const before = i > 0 ? spells[i - 1][1] : day > 0 ? PLANS[planFor(seed, day - 1)].spells.at(-1)?.[1] ?? kind : kind;
  const k = smooth((f - start) / EASE);
  const a = WEATHER[before];
  const b = WEATHER[kind];
  for (const key of WEATHER_FIELDS) out[key] = a[key] + (b[key] - a[key]) * k;
  out.kind = kind;
  return out as Weather; // every field of it is written above
}

/** What a front brings over a column (world/climate.ts surfaceBlockAt): 'snow' in the cold, 'none' in the dry country, where it
 *  is the sand that blows, and 'rain' everywhere else. The country says it and not the ground: every beach and seabed is sand. */
export function fallsOn({ biome, isWater }: { biome: BiomeName; isWater: boolean }): 'snow' | 'rain' | 'none' {
  if (biome === 'snow') return 'snow';
  return (biome === 'desert' || biome === 'mesa') && !isWater ? 'none' : 'rain';
}
