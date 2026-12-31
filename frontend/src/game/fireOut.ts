// fireOut.ts: the last fire is out, or burns low: where a light for it is, and who may bring one. By hand it is struck anew at the brazier, and by night burns low; a lit
// shrine still has its own, and carried home through the dark (night/bringLight.ts) it makes the fire whole and throws the dark back from it. Pure.
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { SHRINE_START_M, shrinePoint } from './frontier.ts';

/** What a fire struck by hand has by night. */
export const LOW_FLAME = 0.5;
/** A light further off than this is no way out of a night, metres. */
const FAR_M = 420;

type Fire = Pick<GameState, 'hearthLit' | 'hearthFlame'>;
type Night = Pick<GameState, 'isDay'> & Partial<Pick<GameState, 'dawnRush'>>;
export const fireIsOut = (s: Fire): boolean => s.hearthLit !== false && s.hearthFlame === 0;
/** Whether the old light carries anybody home: by night it runs under the fire, so not while that is out; by day it runs by itself, and to its ending the story brings whoever
 *  it is owed at any hour. A fire that went out in a night spent away is out until somebody is home to light it. */
export const lightRunsHome = (s: Fire & Pick<GameState, 'isDay'> & Partial<Pick<GameState, 'missions'>>): boolean => !fireIsOut(s) || s.isDay || (s.missions?.giant as { owed?: unknown } | undefined)?.owed === true;
/** Whether a shrine's light would do it good now: not with the morning seconds away. */
export const wantsLight = (s: Fire & Night): boolean => s.hearthLit !== false && !s.isDay && !s.dawnRush && (s.hearthFlame ?? 1) <= LOW_FLAME;
/** A lord of the dark drank it to the last coal and went. The night waits (night/siegeRun.ts), and only a shrine's light makes it burn before the morning. */
export const darkHour = (s: Fire & Night & Partial<Pick<GameState, 'siege'>>): boolean => fireIsOut(s) && !s.isDay && !s.dawnRush && s.siege?.broken === true;

/** Whether this is the day after a night the fire went out in, and it burns again. */
export const darkBefore = (s: Partial<Pick<GameState, 'hearthFlame' | 'isDay' | 'fireOutOn' | 'nightCount'>>): boolean => s.isDay === true && (s.hearthFlame ?? 0) > 0 && !!s.fireOutOn && s.fireOutOn === s.nightCount;

/** The nearest lit shrine that is near enough to home, or null. */
export function lightFor(lit: readonly string[] | undefined, from: Flat): Flat | null {
  let best: Flat | null = null, least = Infinity;
  for (const key of lit ?? []) {
    const at = shrinePoint(key);
    if (!at || Math.hypot(at.x, at.z) > FAR_M) continue;
    const d = Math.hypot(at.x - from.x, at.z - from.z);
    if (d < least) { least = d; best = { x: at.x, z: at.z }; }
  }
  return best;
}
/** The shrine whose light may be taken where `at` stands, or null. */
export const lightHere = (s: Fire & Night & Pick<GameState, 'litShrines' | 'lightCarried'>, at: Flat): Flat | null => {
  const from = !s.lightCarried && wantsLight(s) ? lightFor(s.litShrines, at) : null;
  return from && Math.hypot(from.x - at.x, from.z - at.z) < SHRINE_START_M ? from : null;
};

export interface FireRoad { line: 'road.light.home' | 'road.light.day' | 'road.light.fetch' | 'road.night.out'; to: Flat }
const HOME: Flat = Object.freeze({ x: 0, z: 0 });
/** What the fire asks of the player before all else, and where: null while it burns and they carry nothing. */
export function fireRoad(s: Fire & Night & Pick<GameState, 'lightCarried' | 'litShrines'>, from: Flat | null | undefined): FireRoad | null {
  if (s.lightCarried) return { line: s.isDay ? 'road.light.day' : 'road.light.home', to: HOME };
  if (!fireIsOut(s)) return null;
  const at = wantsLight(s) ? lightFor(s.litShrines, from ?? HOME) : null;
  return at ? { line: 'road.light.fetch', to: at } : { line: 'road.night.out', to: HOME };
}
