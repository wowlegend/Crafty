// shot.ts: a mission's best moments, filmed: the picture leaves the player's eyes for a few seconds, looks at what they just
// did, and comes back. Each browser films its own, while its player stands safe and still; the world goes on. A press ends
// it early. Shot.tsx moves the camera.
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.js';
import { blockingSurfaceUp } from '../input/inputLive.js';

export interface Spot { x: number; y: number; z: number }
/** One cut: the camera goes from `from` to `to` looking at `look`, then `lookTo`, over `ms`, with `title` (a
 *  string's key) written under it. World places. */
export interface Cut { from: Spot; to?: Spot; look: Spot; lookTo?: Spot; ms: number; title?: string }
export interface MissionShot { at: number; cuts: Cut[] }

/** How long before a press may end one, so that the blow that began it does not. */
export const HOLD_MS = 700;

export const lengthOf = (shot: MissionShot) => shot.cuts.reduce((ms, c) => ms + c.ms, 0);

/** The cut running `t` ms in, and how far through it is, 0 to 1; null once they have all run. */
export function cutAt(shot: MissionShot, t: number): { cut: Cut; k: number } | null {
  if (t < 0) return null;
  let left = t;
  for (const cut of shot.cuts) {
    if (left < cut.ms) return { cut, k: left / cut.ms };
    left -= cut.ms;
  }
  return null;
}

/** Film `cuts` now, for a player who is alive and looking at the game. */
export function film(cuts: Cut[]) {
  const s = useGameStore.getState();
  if (blockingSurfaceUp(s) || !cuts.length) return;
  useGameStore.setState({ missionShot: { at: worldNow(), cuts } });
}

/** Asked as the missions tick: a film whose camera never came must not hold the player for good. */
export function overdue() {
  const shot = useGameStore.getState().missionShot;
  if (shot && worldNow() - shot.at > lengthOf(shot)) endShot();
}

export function endShot() {
  if (useGameStore.getState().missionShot) useGameStore.setState({ missionShot: null });
}
