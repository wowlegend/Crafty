// @vitest-environment jsdom
// The first dragon's death: it pays, says what is left to do, and the game goes on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { DYING_MS, useBossSystem } from './bossSystem.js';
import { blightHeartSite } from './blightHeart.js';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { bossTierStats, BOSS_BASE_LEVEL } from '../game/bossTier.js';
import { coveringSurfaceUp } from '../ui/panelState.js';
import { on, EVENTS } from '../game/eventBus.js';
import { MISSION_STRINGS } from '../missions/strings.js';
import { NIGHT_STRINGS, mergeStrings } from '../night/nightStrings.js';
import { BEATS } from '../night/questSpine.js';
import { SpineCard } from '../night/questSpineViews.jsx';

vi.mock('../render/dragonLoader.js', () => ({ preloadDragon: () => {}, shouldPreloadAtMount: () => false }));

const lair = blightHeartSite();
const S = () => useGameStore.getState();
let grantXP, sting, off;
beforeEach(() => {
  vi.useFakeTimers();
  grantXP = GameMethods.grantXP;
  GameMethods.grantXP = vi.fn();
  sting = vi.fn();
  off = on(EVENTS.victory, sting);
});
afterEach(() => {
  off();
  cleanup();
  vi.useRealTimers();
  GameMethods.grantXP = grantXP;
  useGameStore.setState(useGameStore.getInitialState(), true);
});

function slay(over = {}) {
  useGameStore.setState({ missionCard: null, addNotification: vi.fn(), addToInventory: vi.fn(), playerPosition: { x: lair.x, y: 40, z: lair.z }, nightCount: 5, ...over });
  const hook = renderHook(() => useBossSystem(BOSS_BASE_LEVEL));
  act(() => { vi.advanceTimersByTime(1600); });
  expect(S().bossActive, 'SETUP: the dragon never woke').toBe(true);
  act(() => S().damageBoss(99999));
  hook.rerender();
  expect(S().missionCard, 'its fall was told over its dying').toBeNull();
  act(() => { vi.advanceTimersByTime(DYING_MS + 100); });
}

describe('the first dragon falls, with the giant still to come', () => {
  it('pays, is a tier stronger next time, and neither wins the game nor covers it', () => {
    slay();
    expect(GameMethods.grantXP).toHaveBeenCalledWith(bossTierStats(0).xpReward, expect.any(String));
    expect(S().addToInventory).toHaveBeenCalledWith('Crown of the Dragon King', 1);
    expect({ tier: S().bossTier, slain: S().bossDefeated, won: S().gameWon, ending: S().endingPending, covered: coveringSurfaceUp(S()) })
      .toEqual({ tier: 1, slain: true, won: false, ending: false, covered: false });
    expect(sting, 'it fell without its sting').toHaveBeenCalledTimes(1);
  });

  it('points on to the treasure, or, where that is taken, only says the land is safe', () => {
    slay();
    expect(S().missionCard).toMatchObject({ id: 'mission.dragon.fellFirst', grand: true });
    expect(S().addNotification.mock.calls.map(([key]) => key), 'two things said at once that it fell').not.toContain('notice.bossDefeated');
    cleanup();
    slay({ bossTier: 0, bossDefeated: false, bossHealth: bossTierStats(0).health, missions: { giant: { done: true } } });
    expect(S().missionCard).toMatchObject({ id: 'mission.dragon.fell' });
    for (const table of Object.values(MISSION_STRINGS)) for (const id of ['fell', 'fellFirst']) { expect(table[`mission.dragon.${id}`]).toBeTruthy(); expect(table[`mission.dragon.${id}.text`]).toBeTruthy(); }
  });

  it('is met in a world already won by its treasure', () => {
    slay({ gameWon: true, missions: { giant: { done: true } } });
    expect(S().bossTier).toBe(1);
  });

  it('Old Pike\'s last word sends the player after the treasure, until it is taken', () => {
    mergeStrings(NIGHT_STRINGS);
    const last = { mode: 'done', index: BEATS.findIndex((b) => b.id === 'dragon'), who: 'Pike', at: 0 };
    useGameStore.setState({ spineCard: last, missions: {} });
    render(<SpineCard />);
    expect(screen.getByTestId('spine-card').textContent).toContain(NIGHT_STRINGS.en['spine.dragon.doneOn']);
    cleanup();
    useGameStore.setState({ spineCard: { ...last }, missions: { giant: { done: true } } });
    render(<SpineCard />);
    expect(screen.getByTestId('spine-card').textContent).toContain(NIGHT_STRINGS.en['spine.dragon.done']);
  });
});
