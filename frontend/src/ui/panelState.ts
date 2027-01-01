// panelState.ts: what is up over the game, told from the store alone, so that the keys, the title, the pause and the world's clock all go by
// one answer.
//
// A panel is a full-screen surface with a scrim over the canvas and a control of its own that closes it, and every reader counts on all of
// that: the keys act on it and not on the world, the canvas slows down behind it, and it is the player's way back, so no other is offered.
// Something that lacks one of them, like the readout of F3, is none: listed here, it would leave a player with no input and nothing to press.
import type { GameState } from '../store/gameState.ts';

export const PANEL_FLAGS = [
  'showInventory', 'showForge', 'showBuildingTools', 'showSettings',
  'showChestInterface', 'showTradingInterface', 'showWorldManager', 'showCredits', 'showQuestLog', 'showControls',
  'showPowers', 'showAchievements', 'showFieldGuide', 'showCrates', 'showDark', 'showFriends', 'showPupName', 'showSeaMap', 'showLandMap', 'showHomeScreen', 'showPicture', 'showShop',
] as const satisfies readonly (keyof GameState)[];
export type PanelFlag = (typeof PANEL_FLAGS)[number];

/** Every `show...` flag of the store is a panel: one the list above forgot stops here, where the world would have run on behind it. */
export type Forgotten = None<Exclude<Extract<keyof GameState, `show${string}`>, PanelFlag>>;
type None<Left extends never> = Left;

/** The store's state, or any object with these of its fields. */
type Panels = { readonly [K in PanelFlag]?: unknown };
type Surfaces = Panels & { readonly [K in 'endingPending' | 'graphicsLost' | 'slotConflict' | 'visitOver']?: unknown };
type Shown = Surfaces & { readonly gameStarted?: boolean; readonly isAlive?: boolean; readonly isSpawnChunkLoaded?: boolean; readonly worldDrawn?: boolean };

export function isAnyPanelOpen(state: Panels): boolean {
  for (const flag of PANEL_FLAGS) if (state[flag]) return true;
  return false;
}

/** Whether a surface covers the live game, each with its own way back: a panel, the ending, the lost graphics, the world saved in another tab,
 *  or the end of a visit to a friend's. The death screen is `isAlive`'s to say, and every reader asks that first. */
export const coveringSurfaceUp = (state: Surfaces): boolean =>
  isAnyPanelOpen(state) || !!state.endingPending || !!state.graphicsLost || !!state.slotConflict || !!state.visitOver;

/** With the input gone: whether the title is up. Never once a game has begun, where a mouse let go is a pause. */
export const shouldShowTitleMenu = (state: Shown): boolean => state.isAlive !== false && !state.gameStarted && !isAnyPanelOpen(state);

/**
 * With the input gone: whether PAUSED and its button are up. The browser refuses the mouse to a page right after the player's own Esc, whatever
 * the page does, and only a fresh press can give it back; a player left with no input and nothing to press is killed where they stand. So it is
 * told from the state and opened by nobody: no way of closing a panel can forget it.
 */
export function shouldShowResumeOverlay(state: Shown): boolean {
  if (state.isAlive === false || !state.gameStarted) return false;
  // Start was pressed before the world was there: the painting has the screen (ui/title/Waking.tsx), and there may be no canvas yet to take a lock.
  if (state.isSpawnChunkLoaded === false || state.worldDrawn === false) return false;
  return !coveringSurfaceUp(state);
}

/** As the mouse is let go in play (the player's Esc): whether the settings open, which is the pause. */
export const shouldOpenPauseOnUnlock = (state: Shown): boolean => !!state.isAlive && !!state.gameStarted && !coveringSurfaceUp(state);
