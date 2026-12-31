// dayNight.ts: the clock of day and night, and what the nights bring: how many monsters, the notice, the morning's reward. `gameTime` counts from a
// dawn; whether it is day follows from it alone (isDayAtUnit).
import type { Line } from '../i18n/i18n.ts';
import type { ItemName } from '../data/items.ts';
import { PACE } from './vigil.ts';

/** A day half or a night half, in units of `gameTime`. */
export const HALF_CYCLE_UNITS = 600;
export const CYCLE_UNITS = 1200;

/** Real seconds from one dawn to the next. The first dusk then comes after four minutes: time to light a Hearth, and the first night is over within
 *  ten. */
export const DAY_LENGTH_SECONDS = 480;

/** Units a real second. A half must be a whole number of ticks of it, so that one falls exactly on each dusk and dawn. */
export const GAME_UNITS_PER_SECOND = CYCLE_UNITS / DAY_LENGTH_SECONDS;

/** Whether the clock passes a dusk or a dawn on its way from one time to the other, however long the step. */
export function crossedHalfCycle(prevTime: number, nextTime: number): boolean {
  return Math.floor(nextTime / HALF_CYCLE_UNITS) !== Math.floor(prevTime / HALF_CYCLE_UNITS);
}

/** Whether it passes a dusk: a real nightfall, which is what counts the nights. A load or a jump sets the time and passes nothing. */
export function crossedIntoNight(prevTime: number, nextTime: number): boolean {
  return crossedHalfCycle(prevTime, nextTime) && !isDayAtUnit(nextTime);
}

/** Day or night at a time. */
export function isDayAtUnit(t: number): boolean {
  return Math.floor(t / HALF_CYCLE_UNITS) % 2 === 0;
}

/** Whether the clock goes on: in play, alive, and the page shown. On touch nothing else stops it when a page is switched away from, and its saves
 *  would refuse the shown tab's. */
export function shouldAdvanceClock({ isWorldBuilt, active, isAlive, hidden }: { isWorldBuilt?: boolean; active?: boolean; isAlive?: boolean; hidden?: boolean } = {}): boolean {
  return !!isWorldBuilt && !!active && isAlive !== false && !hidden;
}

/** When the siege's captain falls the night runs out at this many units a second, so that day comes within seconds. */
export const DAWN_RUSH_UNITS_PER_SECOND = 60;

/** The first day waits here, late in its afternoon and before anything warns of the dusk (game/dayPhase.ts), for a Hearth never lit. */
export const FIRST_DAY_WAITS_AT = 480;

/**
 * The step the clock takes from `state` for `seconds` gone by: GAME_UNITS_PER_SECOND each, or during a rush (`dawnRush` set, to dawn at
 * night and to dusk by day) the rush rate, clamped so the tick lands exactly on the crossing and setGameTime sees one. No night has
 * come to a world whose Hearth is still cold: a player who takes their time over the first blow keeps the day until they strike it.
 */
export function clockStep({ gameTime = NaN, dawnRush, hearthLit, nightCount = 0, vigil }: { gameTime?: number; dawnRush?: object | null; hearthLit?: boolean; nightCount?: number; vigil?: object | null } = {}, seconds = 1): number {
  if (!dawnRush || !Number.isFinite(gameTime)) {
    const step = GAME_UNITS_PER_SECOND * seconds * (vigil ? PACE[isDayAtUnit(gameTime) ? 'day' : 'night'] : 1);
    return hearthLit === false && !nightCount && isDayAtUnit(gameTime) ? Math.min(step, Math.max(0, FIRST_DAY_WAITS_AT - (gameTime % CYCLE_UNITS))) : step;
  }
  const toEdge = HALF_CYCLE_UNITS - (((gameTime % HALF_CYCLE_UNITS) + HALF_CYCLE_UNITS) % HALF_CYCLE_UNITS);
  return Math.min(DAWN_RUSH_UNITS_PER_SECOND * seconds, toEdge);
}

/** A calm day: the most monsters at once, and how many of them are hostile. */
const DAY_MAX_MOBS = 16;
const DAY_HOSTILE_CHANCE = 0.7;

/** Each night lived through adds to both, to a limit. */
const SIEGE_MOBS_PER_NIGHT = 4;
const SIEGE_MOBS_RAMP_CAP = 24;
const SIEGE_HOSTILE_PER_NIGHT = 0.05;
const SIEGE_HOSTILE_CAP = 0.95;

/** And so does each tier of distance from home (world/zoneTier.ts), by day too. */
const SIEGE_MOBS_PER_TIER = 2;
const SIEGE_MOBS_TIER_CAP = 8;
const SIEGE_HOSTILE_PER_TIER = 0.04;
const SIEGE_HOSTILE_TIER_CAP = 0.98;

/** How hard the world presses after `n` nights, at distance tier `z`. */
export function siegeParams(n: number, z = 0): { hostileChance: number; maxMobs: number } {
  const tierMobs = Math.min(z * SIEGE_MOBS_PER_TIER, SIEGE_MOBS_TIER_CAP);
  const maxMobs = DAY_MAX_MOBS + Math.min(n * SIEGE_MOBS_PER_NIGHT, SIEGE_MOBS_RAMP_CAP) + tierMobs;
  const baseHostile = Math.min(DAY_HOSTILE_CHANCE + n * SIEGE_HOSTILE_PER_NIGHT, SIEGE_HOSTILE_CAP);
  const hostileChance = Math.min(baseHostile + z * SIEGE_HOSTILE_PER_TIER, SIEGE_HOSTILE_TIER_CAP);
  return { hostileChance, maxMobs };
}

/** The nightfall notice: which night it is, and how bad. */
const SIEGE_TIERS: readonly (readonly [upTo: number, key: Line])[] = Object.freeze([
  [1, 'notice.siege.first'], [2, 'notice.siege.harder'], [4, 'notice.siege.intensifies'], [6, 'notice.siege.ferocious'],
  [Infinity, 'notice.siege.relentless'],
]);

export function siegeWarning(n: number): { key: Line; vars: { n: number } } {
  return { key: SIEGE_TIERS.find(([upTo]) => n <= upTo)![1], vars: { n } };
}

/** For each night lived through, times its number. */
const DAWN_XP_PER_NIGHT = 50;
const DAWN_COINS_PER_NIGHT = 10;
/** From this night on each morning pays the same, as the nights ask the same (night/siegeDirector.ts). */
const DAWN_PAYS_TO = 12;

const DAWN_LOOT_BY_RARITY = {
  rare: 'Health Potion',
  epic: 'Emerald',
  legendary: 'Diamond',
} as const satisfies Record<string, ItemName>;

function dawnLootRarity(nightNumber: number): keyof typeof DAWN_LOOT_BY_RARITY {
  if (nightNumber >= 5) return 'legendary';
  if (nightNumber >= 3) return 'epic';
  return 'rare';
}

/** What living through a night pays. A blood moon's night pays no coins: its monsters carried them. With the fire out at dawn it pays half, and nothing for
 *  the bag: who hides till morning is not paid as who kept it. */
export function dawnReward(night: number, blood = false, kept = true) {
  const n = Math.min(night, DAWN_PAYS_TO);
  const held = kept || blood;
  const lootRarity = dawnLootRarity(n);
  return {
    xp: Math.ceil(DAWN_XP_PER_NIGHT * n * (held ? 1 : 0.5)),
    coins: blood ? 0 : Math.ceil(DAWN_COINS_PER_NIGHT * n * (held ? 1 : 0.5)),
    lootRarity,
    lootItem: held ? DAWN_LOOT_BY_RARITY[lootRarity] : null,
  };
}

/** A time of day counted from midnight (0.25 dawn, 0.5 noon) as a `gameTime`, which counts from dawn. */
export function gameTimeForTimeOfDay(t: number): number {
  const n = Number(t);
  const frac = Number.isFinite(n) ? ((n % 1) + 1) % 1 : 0;
  const fromDawn = ((frac - 0.25) + 1) % 1; // midnight-origin -> dawn-origin
  return Math.round(fromDawn * CYCLE_UNITS) % CYCLE_UNITS;
}
