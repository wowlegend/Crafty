// worldClock.ts — the ONE place a useFrame asks "how much world time passed this frame?" (QUEUE R2.6).
// Two things hold the world: a hitstop, and the player pausing (isPlayPaused below). Both reach every consumer through
// the one scale, the world clock, and isWorldFrozenNow for the timers that run outside the frame loop.
//
// Hitstop holds the WORLD (game/hitstop.js). It used to reach only the consumers that had each been edited to
// read worldTimeScale, so allies, projectiles, particles, zones, orbs and loot moved through every freeze.
// Now every useFrame that takes a delta routes it through worldDelta or realDelta, and a lint rule
// (oxlint.config.ts) fails any that reads its frame delta raw — so a new world system cannot
// forget to freeze without saying, at its own call site, that it runs on real time.
//
// ONE ANSWER PER FRAME (review #3, R4.10): the freeze scale is computed once, by systems/WorldClockTicker.jsx
// (mounted in GameScene, running before every other useFrame), and read by every consumer. Recomputed per call,
// it cost a clock read and a store read per mob per frame, and two consumers in one frame could straddle the
// moment the freeze ended and disagree about whether the world was frozen.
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
 * The player has stopped the game: play has begun, they are alive, and their input is not live (input/inputLive.js):
 * the input gate is down (ESC, a key-opened panel, the touch Pause), or a surface covers the game whatever opened it (a
 * panel, the ending, the lost-context panel). A chest opened from the world on touch drops no gate, which is why the
 * surfaces are read: with the gate alone the world runs on behind the chest and a mob can kill the player inside the
 * menu. A desktop window losing focus pauses too, because the browser must exit pointer lock then (Pointer Lock 2.0,
 * "Pointer lock must be exited if ... the user agent, window, or tab loses focus"). On touch nothing clears the gate
 * when the page is hidden (input/letGo.ts lets go only of what is held), so a hidden page is read as a pause of its own
 * (pausedIn): whoever answers a message comes back to the moment they left.
 * A world with friends in it never stops for one of them. The world behind the title keeps running, though nothing in it hunts
 * or hurts whoever has not come in yet (store.atTitle), and the death screen is not a pause.
 */
export function isPlayPaused(s: Flags = {}, active = s.active) {
  return !!s.gameStarted && s.isAlive !== false && !inSession() && !gameIsUp(s, !!active);
}

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** Whoever puts the page away stops the world, the fallen too: they came back to the death screen in another day. */
function pausedIn(state: GameState) {
  return hidden() ? !!state.gameStarted && !inSession() : isPlayPaused(state, getInput().active);
}

/**
 * Advance the world one frame: this frame's freeze scale, and the WORLD clock — wall time minus every frozen
 * span (R2.7). A CLOSED FORM, not an accumulation over ticks: the store banks each finished burst's span when the
 * next one starts (hitstopFrozenTotal), and the burst in force contributes its elapsed part. Summing overlaps per
 * tick lost a burst that ended and another that began between two frames (review #5, R6.6). A pause holds the
 * clock at the reading of the tick that first saw it.
 * Called once per frame by systems/WorldClockTicker.jsx, and as the page goes out of sight, for no frame is drawn then; tests call it directly with an injected `now`.
 */
export function tickWorldClock(now = performance.now()) {
  const state = useGameStore.getState();
  const { hitstopUntil = 0, hitstopStart = 0, hitstopFrozenTotal = 0, slowMoStart = 0, slowMoLostTotal = 0 } = state;
  const paused = pausedIn(state);
  // The killing blow's slow motion (game/slowMo.js) slows the world the same way, closed form: the ramp in force
  // contributes its part, every earlier one is banked in slowMoLostTotal.
  const unfrozen = now - hitstopFrozenTotal - Math.max(0, Math.min(now, hitstopUntil) - hitstopStart)
    - slowMoLostTotal - slowMoLost(now, slowMoStart);
  advance(now, unfrozen, paused, worldTimeScale(now, hitstopUntil) * slowMoScale(now, slowMoStart));
}

/**
 * Is the world held RIGHT NOW, paused or in a hitstop? The same rule the frame scale applies, read at the call, for a
 * setInterval tick: a timer fires between frames, and keeps firing when the frame loop has stopped, so the last
 * frame's answer can be stale. A tick that lands while the world is held is skipped, so a 1 Hz accumulator loses, on
 * average, the time the world spent held: the same time worldNow loses.
 */
export function isWorldFrozenNow(now = performance.now()) {
  const state = useGameStore.getState();
  return pausedIn(state) || worldTimeScale(now, state.hitstopUntil || 0) === 0;
}

/** The world clock of whoever leads this world, the same moment on every friend's screen: a time in shared state (a shrine's
 *  hold) is read against it, and what must look alike to all runs on it. Alone it is worldNow. */
export const leaderNow = () => worldNow() + leaderAhead();

