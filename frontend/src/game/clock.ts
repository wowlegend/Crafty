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

/** The WORLD's clock, ms, on performance.now's scale. A pause and a hitstop hold it, and so every windup, burn and cooldown of the world with it. */
export function worldNow() {
  return worldMs === null ? performance.now() : worldMs;
}

/** The PLAY clock, ms, on performance.now's scale: a pause holds it, a hitstop does not. The hero's own hands go by it, so that a roar held through a
 *  freeze still comes. */
export function playNow() {
  return playMs === null ? performance.now() : playMs;
}

/** A frame's step for what the world does: none while it is held. */
export function worldDelta(delta: number) {
  return frameStep(delta) * scale;
}

/** Is the world frozen this frame? For a frame consumer whose timers are not delta-driven (Dragon's attacks, the spawner). */
export function isWorldFrozen() {
  return scale === 0;
}

/** Has the player stopped the game this frame (isPlayPaused)? A hitstop is not a pause: isWorldFrozen answers for both. */
export function isWorldPaused() {
  return pausedAt !== null;
}

/** A frame's step for what does not freeze with the world: the player, the sky, loose debris. Both are capped alike (game/frameStep.ts), or a player
 *  would outrun a fight by stalling. */
export function realDelta(delta: number) {
  return frameStep(delta);
}
