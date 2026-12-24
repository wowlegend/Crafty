// inputLive.ts — the one answer to "may the player's input act on the world right now".
//
// The input gate (input/inputState.js `active`) says whether the game has the input: the pointer lock on desktop, play
// on touch. It does not say what is on the screen, and an opener need not drop it: a chest opened from the world on touch
// has no lock to lose, and the ending goes up as a store write under a held lock. Read alone, the gate leaves the world
// running and the verbs live behind such a surface. So the answer is derived from what is up, whatever put it there:
// the world clock's pause (game/worldClock.js), the verb seams (performVerb, the primary press, the express keys, the
// panel and spell keys, the wheel, the touch router, the Player loop) and the relock (input/pointerLock.js) all read it.
//
// Pure: no store, no React. Callers pass the store's state and getInput().active.
import type { GameState } from '../store/gameState.ts';
import { leadsWorld } from '../net/role.ts';
import { coveringSurfaceUp } from '../ui/panelState.ts';

/** Any surface that takes the player's input: a covering surface (ui/panelState.js), or the death screen. */
export function blockingSurfaceUp(s: Partial<GameState> | null | undefined): boolean {
  return !!s && (s.isAlive === false || coveringSurfaceUp(s));
}

/** The game has the input, the player is alive, no surface is up and the world can be seen: it runs (game/worldClock.ts). The waking
 *  painting is no surface: the mouse is asked for under it, at the press on Start, and would be given back. */
export function gameIsUp(s: Partial<GameState> | null | undefined, active: boolean | undefined): boolean {
  return !!active && !blockingSurfaceUp(s) && !s?.worldWaking;
}

/** Whether a new player still sees the first line of the story on black, while the land wakes for the opening film (ui/Curtain.tsx). */
export const curtainDown = (s: Partial<GameState> | null | undefined): boolean => !!s?.gameStarted && s.hearthLit === false && !s.opened && !!s.isSpawnChunkLoaded && !!s.worldDrawn && leadsWorld();

/**
 * May input act on the world: the game has the input, the player is alive, no surface is up, no moment is being
 * filmed (missions/shot.ts), and the curtain is up. Not gameStarted:
 * in play `active` is raised only by a granted lock or the touch entry, both of which mark the game started, and the
 * e2e suite's forcePlay raises it without starting the game (tests/e2e/_boot.js). `active` is getInput().active.
 */
export function isInputLive(s: Partial<GameState> | null | undefined, active: boolean | undefined): boolean {
  return gameIsUp(s, active) && !s?.missionShot && !s?.journey && !curtainDown(s);
}
