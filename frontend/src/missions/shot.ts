// shot.ts: a mission's best moments, filmed: the picture leaves the player's eyes for a few seconds, looks at what they just
// did, and comes back. Each browser films its own, while its player is safe and what carries them waits (player/self.ts `filmed`); the world goes on. A press ends
// it early. render/shotView.ts moves the camera.
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore';
import { useWords } from '../store/words.ts';
import { worldNow } from '../game/worldClock.js';
import { blockingSurfaceUp } from '../input/inputLive.js';
import type { Line } from '../i18n/i18n.ts';

export interface Spot { x: number; y: number; z: number }
/** One cut: the camera goes from `from` to `to` looking at `look`, then `lookTo`, over `ms`, with `title` (a
 *  string's key) written under it. World places. */
export interface Cut { from: Spot; to?: Spot; look: Spot; lookTo?: Spot; /** What moves and is followed, asked at every picture, in place of both. */ follow?: () => Spot; ms: number; title?: Line; /** What stands between it and the lens, a tree or a wall, opens up to this many metres before it. */ opens?: number }
export interface MissionShot { at: number; cuts: Cut[]; /** The hero is in it: every other film is of what they see. */ hero?: boolean }

/** How long before a press may end one, so that the blow that began it does not. */
export const HOLD_MS = 700;
/** How long the words that tell how to end one take to read. A press that comes sooner is another of the same hand's blows, and the wait begins anew: a
 *  string of them ends no film. */
export const READ_MS = 600;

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

/** Whether what the player does now is theirs to see to its end: while somebody is after them or has just fallen (the count of a fight lingers), and while the words
 *  over a lord that fell stand. A film that is not of that waits (a player had one cut into the last blow of a lord's fight). */
export const busy = (s: Partial<Pick<GameState, 'fightSize'>>): boolean => (s.fightSize ?? 0) > 0 || useWords.getState().taken;

/** Film `cuts` now, for a player who is alive and looking at the game. */
export function film(cuts: Cut[], hero = false) {
  const s = useGameStore.getState();
  if (blockingSurfaceUp(s) || !cuts.length) return;
  useGameStore.setState({ missionShot: { at: worldNow(), cuts, hero } });
}

/** Asked as the missions tick: a film whose camera never came must not hold the player for good. */
export function overdue() {
  const shot = useGameStore.getState().missionShot;
  if (shot && worldNow() - shot.at > lengthOf(shot)) endShot();
}

type Local = Readonly<{ x: number; h: number; z: number }>;
/** What a chest held, seen from in front of it as it rises (props.tsx Chest: `yaw` is the chest's), with its name. */
export const unveil = (world: (p: Local) => Spot, chest: Local, title: Line, yaw = 0): Cut[] => {
  const x = Math.sin(yaw), z = Math.cos(yaw), at = (out: number, side: number, h: number) => world({ x: chest.x + x * out + z * side, h: chest.h + h, z: chest.z + z * out - x * side });
  return [{ from: at(2.5, 0.8, 1.2), to: at(2.1, -0.2, 1.75), look: at(0, 0, 1.1), lookTo: at(0, 0, 2), ms: UNVEIL_MS, title }];
};
export const UNVEIL_MS = 3300;

export function endShot() {
  if (useGameStore.getState().missionShot) useGameStore.setState({ missionShot: null });
}
