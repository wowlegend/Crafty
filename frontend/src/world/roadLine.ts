// roadLine.ts: what the road (game/road.ts) says to do now, in one line: the screen's, the Journal's and Old Pike's.
import type { Line } from '../i18n/i18n.ts';
import type { GameState } from '../store/gameState.ts';
import { goalOf, story, type Traveller } from '../game/road.ts';
import { HUB_FIRE } from './hubLayout.ts';

/** How near the fire is by it, metres. */
const BY_FIRE_M = 12;
/** The line for where the player is on the road, or null when the road has nothing to say. */
export function roadLine(s: Traveller & Pick<GameState, 'isDay' | 'playerPosition' | 'hearthFlame' | 'dawnRush' | 'siege'>): Line | null {
  const goal = goalOf(s);
  if (!goal || goal === 'fight') return null;
  if (!story.told && !s.isDay) return s.hearthFlame === 0 ? 'road.night.out' : 'road.night.dark'; // among strangers, whatever their own story is at
  if (goal === 'free') return null;
  if (goal === 'pup' && (s.missions?.pup as { pet?: unknown } | undefined)?.pet === true) return 'road.pup.home';
  // Nothing rises over a fire that is being fought for (missions/mend/ring.ts).
  if (goal !== 'night' && !(goal === 'home' && s.siege && !s.siege.broken)) return `road.${goal}`;
  if (s.hearthFlame === 0) return 'road.night.out';
  if (!s.isDay) return 'road.night.dark';
  if (s.dawnRush) return 'road.night.falls';
  const p = s.playerPosition;
  return p && Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z) < BY_FIRE_M ? 'road.night.here' : 'road.night';
}
