// roadLine.ts: what the road (game/road.ts) says to do now, in one line: the screen's, the Journal's and Old Pike's.
import type { Line } from '../i18n/i18n.ts';
import type { GameState } from '../store/gameState.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { fireRoad } from '../game/fireOut.ts';
import { goalOf, story, type Traveller } from '../game/road.ts';
import { inSession, leadsWorld } from '../net/company.ts';
import { vigilRoad } from './vigilRoad.ts';
import { HUB_FIRE } from './hubLayout.ts';

/** How near the fire is by it, metres. */
const BY_FIRE_M = 12;
/** So long before dusk strangers are called to it, whatever they are at, seconds. */
const DUSK_S = 40;
const byFire = ({ playerPosition: p }: Pick<GameState, 'playerPosition'>) => !!p && Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z) < BY_FIRE_M;
/** Whether strangers are to be at the fire: by night, and a little before. */
export const calledToFire = (s: Pick<GameState, 'isDay' | 'gameTime'>) => !s.isDay || HALF_CYCLE_UNITS - (s.gameTime % HALF_CYCLE_UNITS) < DUSK_S * GAME_UNITS_PER_SECOND;
/** Whether the first night comes when the player calls it at the fire (input/talk.ts): not with friends in, who may be anywhere. */
export const nightAwaits = (s: Traveller & Pick<GameState, 'isDay' | 'dawnRush'>) => goalOf(s) === 'night' && s.isDay && !s.dawnRush && leadsWorld() && !inSession();
/** The line for where the player is on the road, or null when the road has nothing to say. */
export function roadLine(s: Traveller & Pick<GameState, 'isDay' | 'gameTime' | 'playerPosition' | 'hearthFlame' | 'dawnRush' | 'siege' | 'hearthLit' | 'lightCarried' | 'litShrines'> & Partial<Pick<GameState, 'vigil'>>): Line | null {
  if (s.vigil) return vigilRoad(s, s.playerPosition).line;
  const goal = goalOf(s);
  if (!goal || goal === 'fight') return null;
  if (!story.told) { // among strangers, whatever their own story is at
    const called = calledToFire(s);
    if (called && s.hearthFlame === 0) return 'road.night.out';
    if (called) return !s.isDay ? 'road.night.dark' : byFire(s) ? 'road.night.here' : 'road.night';
  }
  const fire = fireRoad(s, s.playerPosition);
  if (fire) return fire.line;
  if (goal === 'free') return null;
  if (goal === 'pup' && (s.missions?.pup as { pet?: unknown } | undefined)?.pet === true) return 'road.pup.home';
  // Nothing rises over a fire that is being fought for (missions/mend/ring.ts).
  if (goal !== 'night' && !(goal === 'home' && s.siege && !s.siege.broken)) return `road.${goal}`;
  if (!s.isDay) return 'road.night.dark';
  if (s.dawnRush) return 'road.night.falls';
  // Noon is no time to be told that night is coming: the day is theirs, and so is the word that ends it.
  if (!calledToFire(s)) return !nightAwaits(s) ? 'road.night.later' : byFire(s) ? 'road.night.ready' : 'road.night.free';
  return byFire(s) ? 'road.night.here' : 'road.night';
}
