// inputLive.ts: the one answer to whether what the player presses may act on the world now. `active` (getInput().active) says whether the game has
// the input, the mouse on a computer and play on a touch screen, and not what is on the screen: a chest opened from the world on touch, or the
// ending under a held lock, leaves it true. So everything asks here: the world's clock, the verbs, the keys, the touch layer and the relock.
import type { GameState } from '../store/gameState.ts';
import { leadsWorld } from '../net/role.ts';
import { coveringSurfaceUp } from '../ui/panelState.ts';

/** Any surface that takes the player's input: one that covers the game, or the death screen. */
export const blockingSurfaceUp = (s: Partial<GameState>): boolean => s.isAlive === false || coveringSurfaceUp(s);

/** The game has the input, the player is alive, no surface is up and the world can be seen: it runs (game/worldClock.ts). The waking
 *  painting is no surface: the mouse is asked for under it, at the press on Start, and would be given back. */
export function gameIsUp(s: Partial<GameState>, active: boolean | undefined): boolean {
  return !!active && !blockingSurfaceUp(s) && !s.worldWaking;
}

/** Whether a new player still sees the first line of the story on black, while the land wakes for the opening film (ui/Curtain.tsx). */
export const curtainDown = (s: Partial<GameState>): boolean => !!s.gameStarted && s.hearthLit === false && !s.opened && !!s.isSpawnChunkLoaded && !!s.worldDrawn && leadsWorld();

/** May input act on the world: the game is up, no moment is being filmed (missions/shot.ts), and the curtain is up. */
export function isInputLive(s: Partial<GameState>, active: boolean | undefined): boolean {
  return gameIsUp(s, active) && !s.missionShot && !s.journey && !curtainDown(s);
}
