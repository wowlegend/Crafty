// starFalls.ts: where and when stars come down (stars.ts). Pure: a night's stars are worked out from the world's seed and the number of the night,
// so every friend sees the same ones and nothing is kept but which were taken.
import type { Point } from '../../types/place.ts';
import { CYCLE_UNITS, HALF_CYCLE_UNITS } from '../../game/dayNight.ts';

/** One star at most to a square this wide, metres, and the share of the squares that get one in a night. */
export const SKY_CELL_M = 560, SHARE = 0.75;
/** The part of a night in which they come down: early enough that there is time to go for one. */
const FROM = 0.1, TO = 0.46;
const TRIES = 7;

export interface Star extends Point { key: string; /** On the game's own clock, and when the sun takes it. */ falls: number; ends: number; /** The way it comes from, along the ground. */ dx: number; dz: number }
/** What the land says of a place: null where no star may lie, or else its height. */
export type Ground = (x: number, z: number) => number | null;

function dice(seed: number, night: number, gx: number, gz: number) {
  let h = (seed ^ Math.imul(night, 0x9e3779b1) ^ Math.imul(gx, 0x85ebca6b) ^ Math.imul(gz, 0xc2b2ae35)) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; h = (h ^ (h >>> 15)) >>> 0; return h / 4294967296; };
}
/** How far into the next day a star still lies: till the evening. When the sun took them by noon three went out before one player's eyes in two days, each less than a
 *  hundred metres off, and she came to hate them. */
export const LINGERS = 0.95 * HALF_CYCLE_UNITS;
/** Whose stars lie at `gameTime`, by the number of the night from the world's first, till they are gone in the morning after it. */
export const nightOf = (gameTime: number) => Math.floor((gameTime - LINGERS) / CYCLE_UNITS);
/** Whether that is a time for them at all. */
export const starsLie = (gameTime: number) => { const t = ((gameTime % CYCLE_UNITS) + CYCLE_UNITS) % CYCLE_UNITS; return t >= HALF_CYCLE_UNITS || t < LINGERS; };
/** The star of one square in one night, or null. */
export function starOf(seed: number, night: number, gx: number, gz: number, ground: Ground): Star | null {
  const roll = dice(seed, night, gx, gz);
  roll();
  if (roll() > SHARE) return null;
  const dusk = night * CYCLE_UNITS + HALF_CYCLE_UNITS, falls = dusk + (FROM + (TO - FROM) * roll()) * HALF_CYCLE_UNITS, a = roll() * Math.PI * 2;
  for (let i = 0; i < TRIES; i++) {
    const x = Math.floor((gx + roll()) * SKY_CELL_M) + 0.5, z = Math.floor((gz + roll()) * SKY_CELL_M) + 0.5, y = ground(x, z);
    if (y !== null) return { key: `${night}:${gx}:${gz}`, x, y, z, falls, ends: (night + 1) * CYCLE_UNITS + LINGERS, dx: Math.cos(a), dz: Math.sin(a) };
  }
  return null;
}
/** The night's stars within `reach` metres of a place. */
export function starsNear(seed: number, night: number, x: number, z: number, reach: number, ground: Ground): Star[] {
  const out: Star[] = [], cell = (v: number) => Math.floor(v / SKY_CELL_M);
  for (let gx = cell(x - reach); gx <= cell(x + reach); gx++) for (let gz = cell(z - reach); gz <= cell(z + reach); gz++) {
    const s = starOf(seed, night, gx, gz, ground);
    if (s && Math.hypot(s.x - x, s.z - z) <= reach) out.push(s);
  }
  return out;
}
