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
import { isCaptureMode } from '../devtest/captureMode';
import { worldTimeScale } from './hitstop.js';
import { frameStep } from './frameStep.js';
import { slowMoScale, slowMoLost } from './slowMo.js';
import { inSession, leaderAhead } from '../net/role.ts';

let scale = 1;
let worldMs: number | null = null;
// The pause is seen per tick, so its span is counted on the hitstop-adjusted clock: a freeze that overlaps a pause
// is then subtracted once, and the world clock can never run backwards.
let pausedAt: number | null = null; // that clock's reading at the tick a pause was first seen; null while playing
let pausedTotal = 0; // that clock's ms spent in every finished pause
// The PLAY clock: wall time minus the pauses alone, for what the player's own hands drive (playNow below).
let playMs: number | null = null;
let playPausedAt: number | null = null; // the wall reading at the tick a pause was first seen; null while playing
let playPausedTotal = 0; // wall ms spent in every finished pause

/** The store's flags, or any object that carries them. */
type Flags = Partial<Pick<GameState, 'gameStarted' | 'isAlive'>> & { active?: boolean; captureMode?: boolean };

/**
 * The player has stopped the game: play has begun, they are alive, and their input is not live (input/inputLive.js):
 * the input gate is down (ESC, a key-opened panel, the touch Pause), or a surface covers the game whatever opened it (a
 * panel, the ending, the lost-context panel). A chest opened from the world on touch drops no gate, which is why the
 * surfaces are read: with the gate alone the world runs on behind the chest and a mob can kill the player inside the
 * menu. A desktop window losing focus pauses too, because the browser must exit pointer lock then (Pointer Lock 2.0,
 * "Pointer lock must be exited if ... the user agent, window, or tab loses focus"). On touch nothing clears the gate
 * when the page is hidden (input/blurReset.js clears only held intents), so a hidden page is read as a pause of its own
 * (pausedIn): whoever answers a message comes back to the moment they left.
 * A world with friends in it never stops for one of them. The world behind the title keeps running, the death screen is not a pause, and under capture the visual harness
 * holds the world its own way.
 */
export function isPlayPaused(s: Flags = {}, active = s.active, captureMode = s.captureMode) {
  return !!s.gameStarted && s.isAlive !== false && !captureMode && !inSession() && !gameIsUp(s, !!active);
}

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function pausedIn(state: GameState) {
  return isPlayPaused(state, getInput().active && !hidden(), isCaptureMode());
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
  if (paused && pausedAt === null) pausedAt = unfrozen;
  else if (!paused && pausedAt !== null) { pausedTotal += unfrozen - pausedAt; pausedAt = null; }
  scale = paused ? 0 : worldTimeScale(now, hitstopUntil) * slowMoScale(now, slowMoStart);
  worldMs = (pausedAt ?? unfrozen) - pausedTotal;
  if (paused && playPausedAt === null) playPausedAt = now;
  else if (!paused && playPausedAt !== null) { playPausedTotal += now - playPausedAt; playPausedAt = null; }
  playMs = (playPausedAt ?? now) - playPausedTotal;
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

/**
 * The WORLD clock, ms, in performance.now()'s units: it does not advance through a hitstop (QUEUE R2.7). The AI
 * worker's timers (windup, brace, charge, recovery), the windup telegraph and the dragon's attack timers read it,
 * so a freeze HOLDS them rather than spending them — a windup begun before your hit no longer expires inside
 * the freeze and strikes the frame it ends. Before the first tick it is the wall clock.
 */
export function worldNow() {
  return worldMs === null ? performance.now() : worldMs;
}

/** The world clock of whoever leads this world, the same moment on every friend's screen: a time in shared state (a shrine's
 *  hold) is read against it, and what must look alike to all runs on it. Alone it is worldNow. */
export const leaderNow = () => worldNow() + leaderAhead();

/**
 * The PLAY clock, ms, in performance.now()'s units: a pause holds it, a hitstop does not. The Aspect verbs read it (the
 * roar's charge and form, the grab's hold, the snare and fuse channels, their cooldowns): a pause must hold the form
 * the player left, but a hitstop freezes the world the hands act on, not the hands, so a roar held through a perfect
 * dodge's freeze or the dragon's tell still commits. Before the first tick it is the wall clock.
 */
export function playNow() {
  return playMs === null ? performance.now() : playMs;
}

/**
 * A world-simulating useFrame's delta: 0 through a hitstop freeze or a pause, the frame's step otherwise. The step is
 * the frame's delta capped at MAX_FRAME_STEP_SEC (game/frameStep.js), the same cap realDelta applies, so a long frame
 * advances the world and the player by the same time.
 */
export function worldDelta(delta: number) {
  return frameStep(delta) * scale;
}

/** Is the world frozen this frame? For a frame consumer whose timers are not delta-driven (BossEntity's attacks, the spawner). */
export function isWorldFrozen() {
  return scale === 0;
}

/** Has the player stopped the game this frame (isPlayPaused)? A hitstop is not a pause: isWorldFrozen answers for both. */
export function isWorldPaused() {
  return pausedAt !== null;
}

/**
 * A useFrame that runs on REAL time on purpose — the player controller (it applies the freeze to its own
 * motion), the sky's mood lerp, the weather, the physics debris. It does not freeze: the name is the decision, made
 * where it is reviewed. It is capped like worldDelta (game/frameStep.js): the player walking a whole stalled frame
 * while every pursuer walked only the cap is how a fight was out-walked.
 */
export function realDelta(delta: number) {
  return frameStep(delta);
}
