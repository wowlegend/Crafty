import { describe, expect, it } from 'vitest';
import { PANEL_FLAGS, shouldOpenPauseOnUnlock, shouldShowResumeOverlay, shouldShowTitleMenu } from './panelState.ts';

// With the input gone in a live game exactly one thing says how to go on: the surface that is up, or PAUSED, and never the title over it.
describe('what is up once the input is gone', () => {
  const live = { gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: true };
  const said = (s: Parameters<typeof shouldShowTitleMenu>[0]) => [shouldShowTitleMenu(s), shouldShowResumeOverlay(s), shouldOpenPauseOnUnlock(s)];

  it('in play it is the pause, and before play the title', () => {
    expect(said(live)).toEqual([false, true, true]);
    expect(said({ ...live, gameStarted: false })).toEqual([true, false, false]);
  });
  it('a surface that covers the game is its own way back, so nothing comes over it', () => {
    for (const up of [...PANEL_FLAGS, 'endingPending', 'graphicsLost', 'slotConflict', 'visitOver']) expect(said({ ...live, [up]: true }), up).toEqual([false, false, false]);
    for (const up of PANEL_FLAGS) expect(shouldShowTitleMenu({ ...live, gameStarted: false, [up]: true }), up).toBe(false);
  });
  it('the dead have their own screen, and a land still waking has the painting', () => {
    expect(said({ ...live, isAlive: false })).toEqual([false, false, false]);
    expect(shouldShowResumeOverlay({ ...live, isSpawnChunkLoaded: false })).toBe(false);
    expect(shouldShowResumeOverlay({ ...live, worldDrawn: false })).toBe(false);
  });
});
