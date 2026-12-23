// clock.ts: the readings of the game's clocks: the world's, which a freeze and a pause hold, and the play clock, which only a pause does.
// It knows nothing of why they are held. worldClock.ts does, and winds this once a frame; most code asks there, and what the store itself
// needs asks here, for worldClock.ts reads the store.
import { frameStep } from './frameStep.ts';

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

/** Wind the clocks to `now`: `unfrozen` is `now` less every freeze so far, `pace` the share of a frame the world takes when not paused. */
export function advance(now: number, unfrozen: number, paused: boolean, pace: number) {
  if (paused && pausedAt === null) pausedAt = unfrozen;
  else if (!paused && pausedAt !== null) { pausedTotal += unfrozen - pausedAt; pausedAt = null; }
  scale = paused ? 0 : pace;
  worldMs = (pausedAt ?? unfrozen) - pausedTotal;
  if (paused && playPausedAt === null) playPausedAt = now;
  else if (!paused && playPausedAt !== null) { playPausedTotal += now - playPausedAt; playPausedAt = null; }
  playMs = (playPausedAt ?? now) - playPausedTotal;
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

/**
 * The PLAY clock, ms, in performance.now()'s units: a pause holds it, a hitstop does not. The Aspect verbs read it (the
 * roar's charge and form, the snare and fuse channels, their cooldowns): a pause must hold the form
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
