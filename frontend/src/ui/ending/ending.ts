// ending.ts — the door to the ending (EndingScreen.tsx, its own chunk): who opens it, who closes it, and what it is loaded
// ahead of. The store's `endingPending` says it is up, on this browser, for its own player; it covers the game
// (ui/panelState.js) until Keep exploring.
import { useGameStore } from '../../store/useGameStore';
import { requestGameLock } from '../../input/pointerLock.ts';
import { act, leadsWorld } from '../../net/role.ts';
import { onceRetrying } from '../panels/lazyPanels.js';
import { registerTestHook } from '../../devtest/testBridge.ts';

/** The screen's chunk, fetched once, and again after a failure. */
export const loadEnding = onceRetrying(() => import('./EndingScreen.tsx'));
/** Fetch it and its picture ahead: called as the last fight begins, so the ending never waits on the network. */
export const preloadEnding = (): void => { loadEnding().then((m: typeof import('./EndingScreen.tsx')) => m.preloadPicture()).catch(() => {}); };

/** The world is won: its treasure has just been taken. Call it once, on every browser that saw it, for its own player. */
export function showEnding(): void {
  if (leadsWorld()) useGameStore.getState().markGameWon();
  useGameStore.setState({ endingPending: true });
}
registerTestHook('showEnding', showEnding);

/** The player has chosen: their world owes them this ending no more (missions/giant/rules.ts), once it is next saved. */
export const answered = (): void => { if (leadsWorld()) act('missions.giant', { event: 'ended' }); };

/** Back to the world, with everything kept. The press is the gesture that can take the pointer again (input/pointerLock.js). */
export function closeEnding(): void {
  answered();
  useGameStore.setState({ endingPending: false });
  requestGameLock(useGameStore.getState());
}
