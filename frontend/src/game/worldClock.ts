// worldClock.ts: the world's time against the wall's. A hitstop holds the world, a slow motion slows it, and a pause stops it, for everything at once: whoever
// draws or moves something takes its time from here (a lint rule sees to it). It is worked out once a frame, before anyone asks
// (systems/WorldClockTicker.tsx), so no two of them disagree.
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { getInput } from '../input/inputState';
import { gameIsUp } from '../input/inputLive.js';
import { worldTimeScale } from './hitstop.js';
import { slowMoScale, slowMoLost } from './slowMo.js';
import { advance, worldNow } from './clock.ts';
import { inSession, leaderAhead } from '../net/role.ts';

export { isWorldFrozen, isWorldPaused, playNow, realDelta, worldDelta, worldNow } from './clock.ts';

/** The store's flags, or any object that carries them. */
type Flags = Partial<Pick<GameState, 'gameStarted' | 'isAlive'>> & { active?: boolean };

/**
 * The player has stopped the game: they have begun, they live, and their input is not live, or something covers the game (input/inputLive.ts). A hidden page is
 * a pause too (pausedIn). A world with friends in it never stops for one of them. The world behind the title keeps running, though nothing in it hunts
 * or hurts whoever has not come in yet (store.atTitle), and the death screen is no pause.
 */
export function isPlayPaused(s: Flags = {}, active = s.active) {
  return !!s.gameStarted && s.isAlive !== false && !inSession() && !gameIsUp(s, !!active);
}

let aside = false;
/** On a screen shared by two apps the page is still in sight while the player types in the other one: it is put away all the same, until it is touched. */
export function putAside(on: boolean) { if (on !== aside) { aside = on; tickWorldClock(); } }

const hidden = () => aside || (typeof document !== 'undefined' && document.visibilityState === 'hidden');

/** Whoever puts the page away stops the world, the fallen too: they came back to the death screen in another day. */
function pausedIn(state: GameState) {
  return hidden() ? !!state.gameStarted && !inSession() : isPlayPaused(state, getInput().active);
}

/** One frame of the world's clock: the wall's, less every span it stood still or ran slow. Each finished span is in the store's totals and the one going on is
 *  worked out anew, so none is lost between two frames. Also called as the page goes out of sight. */
export function tickWorldClock(now = performance.now()) {
  const state = useGameStore.getState();
  const { hitstopUntil = 0, hitstopStart = 0, hitstopFrozenTotal = 0, slowMoStart = 0, slowMoLostTotal = 0 } = state;
  const paused = pausedIn(state);
  const unfrozen = now - hitstopFrozenTotal - Math.max(0, Math.min(now, hitstopUntil) - hitstopStart)
    - slowMoLostTotal - slowMoLost(now, slowMoStart);
  advance(now, unfrozen, paused, worldTimeScale(now, hitstopUntil) * slowMoScale(now, slowMoStart));
}

/** Whether the world stands now, for a timer: those run between frames, and when there are none. */
export function isWorldFrozenNow(now = performance.now()) {
  const state = useGameStore.getState();
  return pausedIn(state) || worldTimeScale(now, state.hitstopUntil || 0) === 0;
}

/** The world clock of whoever leads this world, the same moment on every friend's screen: a time in shared state (a shrine's
 *  hold) is read against it, and what must look alike to all runs on it. Alone it is worldNow. */
export const leaderNow = () => worldNow() + leaderAhead();

