// fish.ts: what lives in the water, and which of it takes a hook. Pure: the caller hands the dice.
//
// `pull` is how hard it runs, `stamina` how many runs it has in it. `body` is its shape and paint (fishModel.js): height
// and width as a share of its length, where it is thickest (0 nose, 1 tail), the tail's span, the fin's height.

import type { Rarity } from '../game/weapons.ts';

const SEASONED_DEEP_M = 9; // water this deep holds what a shore never sees

export interface FishBody {
  high: number;
  wide: number;
  thick: number;
  tail: number;
  fin: number;
  back: string;
  side: string;
  belly: string;
  mark: string;
  marks: 'spots' | 'bars' | 'none';
  glow?: number;
}
/** Where and when it bites: metres deep at least, a river's, the hour, the weather. */
interface Where { deep?: number; fresh?: true; night?: true; day?: true; storm?: true }
/** Centimetres, from the least to the most. */
type Size = readonly [least: number, most: number];
export interface Fish<Id extends string = string> extends Readonly<Where> {
  readonly id: Id;
  readonly rarity: Rarity;
  readonly weight: number;
  readonly cm: Size;
  readonly pull: number;
  readonly stamina: number;
  readonly coins: number;
  readonly body: Readonly<FishBody>;
}

const f = <Id extends string>(id: Id, rarity: Rarity, weight: number, cm: Size, pull: number, stamina: number, coins: number, where: Where, body: FishBody): Fish<Id> => ({ id, rarity, weight, cm, pull, stamina, coins, ...where, body });

export const FISH = [
  f('pebbledab', 'common', 30, [14, 30], 0.35, 1, 4, {}, { high: 0.5, wide: 0.12, thick: 0.42, tail: 0.3, fin: 0.16, back: '#8C7A5A', side: '#C9B48A', belly: '#F2E6CC', mark: '#5E4E36', marks: 'spots' }),
  f('coppertail', 'common', 28, [18, 38], 0.45, 1, 5, {}, { high: 0.27, wide: 0.15, thick: 0.36, tail: 0.34, fin: 0.12, back: '#A8512B', side: '#E58A4A', belly: '#FFE0B8', mark: '#7A3116', marks: 'none' }),
  f('mossback', 'common', 22, [22, 46], 0.5, 2, 6, { fresh: true }, { high: 0.36, wide: 0.2, thick: 0.4, tail: 0.3, fin: 0.14, back: '#3F6B3A', side: '#7FA85A', belly: '#E8EFC2', mark: '#2C4A28', marks: 'bars' }),
  f('skipjay', 'common', 24, [16, 34], 0.55, 1, 6, { day: true }, { high: 0.22, wide: 0.14, thick: 0.34, tail: 0.42, fin: 0.1, back: '#2E6FB8', side: '#8CC6EE', belly: '#F6FBFF', mark: '#184A86', marks: 'bars' }),
  f('lanternperch', 'uncommon', 14, [24, 48], 0.6, 2, 14, { night: true }, { high: 0.4, wide: 0.18, thick: 0.4, tail: 0.32, fin: 0.24, back: '#2A2F5C', side: '#4C5AA8', belly: '#FFD98A', mark: '#FFC24A', marks: 'spots', glow: 0.9 }),
  f('stripedtusker', 'uncommon', 13, [36, 70], 0.72, 3, 16, { deep: 3 }, { high: 0.34, wide: 0.2, thick: 0.32, tail: 0.36, fin: 0.22, back: '#23303A', side: '#E9E3CF', belly: '#FFFFFF', mark: '#23303A', marks: 'bars' }),
  f('rosefin', 'uncommon', 12, [26, 52], 0.62, 2, 15, {}, { high: 0.42, wide: 0.15, thick: 0.38, tail: 0.44, fin: 0.34, back: '#B23A6B', side: '#F08CB0', belly: '#FFE9F0', mark: '#7E1F48', marks: 'none' }),
  f('thunderfin', 'rare', 6, [50, 95], 0.88, 4, 40, { storm: true }, { high: 0.26, wide: 0.16, thick: 0.34, tail: 0.46, fin: 0.38, back: '#2B2350', side: '#6E63D8', belly: '#DCE6FF', mark: '#9FE4FF', marks: 'bars', glow: 1.1 }),
  f('glassray', 'rare', 6, [44, 90], 0.8, 3, 36, { deep: 6 }, { high: 0.12, wide: 0.62, thick: 0.4, tail: 0.2, fin: 0.05, back: '#6FC8C0', side: '#A9ECE4', belly: '#F2FFFD', mark: '#3E8E8A', marks: 'spots', glow: 0.35 }),
  f('sunscale', 'rare', 7, [40, 78], 0.78, 3, 38, { day: true }, { high: 0.46, wide: 0.16, thick: 0.4, tail: 0.38, fin: 0.28, back: '#D98A12', side: '#FFCB3D', belly: '#FFF6CF', mark: '#B4610A', marks: 'spots' }),
  f('oldbarnacle', 'legendary', 1.6, [120, 190], 1, 6, 150, { deep: SEASONED_DEEP_M }, { high: 0.4, wide: 0.3, thick: 0.34, tail: 0.3, fin: 0.2, back: '#3B4A52', side: '#74868C', belly: '#D9D2BE', mark: '#E8E0CC', marks: 'spots' }),
  f('emberkoi', 'mythic', 0.5, [70, 110], 0.95, 6, 400, {}, { high: 0.32, wide: 0.22, thick: 0.36, tail: 0.6, fin: 0.32, back: '#C22B12', side: '#FF7A2A', belly: '#FFE7A8', mark: '#FFFFFF', marks: 'spots', glow: 1.6 }),
] as const;
export type FishId = (typeof FISH)[number]['id'];
export const FISH_BY_ID: Readonly<Partial<Record<string, Fish<FishId>>>> = Object.fromEntries(FISH.map((x) => [x.id, x]));

/** What the deep holds. It is fought like a fish, only it is forty metres long and hits back (line.ts `slam`). */
export const TIDEWYRM = { id: 'tidewyrm', rarity: 'mythic', cm: [3200, 5600], coins: 250, chance: 0.08, pull: 0.85, stamina: 4 } as const;

/** What is not a fish and comes up all the same. */
export const FLOTSAM = [
  { id: 'soggyboot', rarity: 'common', coins: 2, chance: 0.05 },
  { id: 'corkedbottle', rarity: 'rare', coins: 60, chance: 0.025 },
] as const;
export type FlotsamId = (typeof FLOTSAM)[number]['id'];
/** Whatever a line can bring up. Its name is `fish.<id>` in the words (strings.js). */
export type CatchId = FishId | FlotsamId | typeof TIDEWYRM.id;

/** What takes the hook. */
export interface Catch {
  id: CatchId;
  rarity: Rarity;
  coins: number;
  /** Its length; flotsam has none. */
  cm?: number;
  /** How it fights; flotsam does not. */
  fish?: Pick<Fish, 'pull' | 'stamina'>;
  flotsam?: true;
  /** The Tidewyrm. */
  monster?: true;
}

/** Metres deep, and whether it is a river's. */
export interface Water { depth: number; fresh: boolean }
/** With the hour and the weather. */
export interface Waters extends Water { night: boolean; storm: boolean }

export function livesHere(fish: Readonly<Where>, water: Waters) {
  if (fish.deep && water.depth < fish.deep) return false;
  if (fish.fresh && !water.fresh) return false;
  if (fish.night && !water.night) return false;
  if (fish.day && water.night) return false;
  return !(fish.storm && !water.storm);
}

/** How likely each fish is at this water, [[fish, share]], the shares summing to 1. Deep water favours the rare. */
export function shares(water: Waters): [fish: Fish<FishId>, share: number][] {
  const deep = Math.min(1, water.depth / 14);
  const lift: Record<Rarity, number> = { common: 1, uncommon: 1 + deep, rare: 1 + 2 * deep, legendary: 1 + 3 * deep, mythic: 1 + 3 * deep };
  const here = FISH.filter((x) => livesHere(x, water)).map((x) => [x, x.weight * lift[x.rarity]] as const);
  const sum = here.reduce((a, [, w]) => a + w, 0);
  return here.map(([x, w]) => [x, w / sum]);
}

/** What takes the hook, with its size. `roll()` is 0 to 1. */
export function takeBait(water: Waters, roll: () => number): Catch {
  let r = roll();
  if (water.depth >= SEASONED_DEEP_M && r < TIDEWYRM.chance) {
    const long = TIDEWYRM.cm[0] + (TIDEWYRM.cm[1] - TIDEWYRM.cm[0]) * roll();
    return { id: TIDEWYRM.id, rarity: TIDEWYRM.rarity, cm: Math.round(long), coins: TIDEWYRM.coins, fish: TIDEWYRM, monster: true };
  }
  r = roll();
  for (const x of FLOTSAM) { if (r < x.chance) return { id: x.id, rarity: x.rarity, coins: x.coins, flotsam: true }; r -= x.chance; }
  r = roll();
  const list = shares(water);
  let fish = list[list.length - 1][0];
  for (const [x, p] of list) { if (r < p) { fish = x; break; } r -= p; }
  // Most are middling and a few are giants.
  const k = Math.pow(roll(), 1.7);
  const cm = Math.round(fish.cm[0] + (fish.cm[1] - fish.cm[0]) * k);
  return { id: fish.id, rarity: fish.rarity, cm, coins: Math.round(fish.coins * (0.8 + 0.7 * k)), fish };
}
