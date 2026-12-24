// @vitest-environment jsdom
// The first dragon's death: it pays, says what is left to do, and the game goes on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { DYING_MS, useBossSystem } from './encounter.ts';
import { blightHeartSite } from '../world/blightHeart.js';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { bossTierStats, BOSS_BASE_LEVEL } from '../game/bossTier.js';
import { coveringSurfaceUp } from '../ui/panelState.js';
import { on, EVENTS } from '../game/eventBus.js';
import { PIECES } from '../game/story.ts';
import { MissionCard } from '../missions/hud.tsx';
import { tIn } from '../i18n/i18n.ts';

vi.mock('./loader.ts', () => ({ preloadDragon: () => {}, shouldPreloadAtMount: () => false }));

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

  it('shows the crown it leaves on the card that tells of its fall, and names the scales too', () => {
    slay();
    expect(S().addNotification).toHaveBeenCalledWith('notice.mobDropped', 'loot', expect.objectContaining({ vars: { items: ['Crown of the Dragon King', ...Array(3).fill('Dragon Scale')] } }));
    render(<MissionCard />);
    expect(screen.getByTestId('card-prize').textContent).toBe(tIn('en', 'mission.dragon.crown'));
  });

  const done = (...ids) => Object.fromEntries(ids.map((id) => [id, { done: true }]));
  it('points on to what is left of the ring: the sleeping island, the places still broken, or nothing', () => {
    slay({ missions: done(...PIECES.slice(0, 5)) });
    expect(S().missionCard).toMatchObject({ id: 'mission.dragon.fellFirst', grand: true });
    expect(S().addNotification.mock.calls.map(([key]) => key), 'two things said at once that it fell').not.toContain('notice.bossDefeated');
    cleanup();
    for (const [ids, id] of [[['bell'], 'fellEarly'], [['bell', 'mirror', 'pup', 'maps', 'giant'], 'fellEarly'], [PIECES, 'fell']]) {
      slay({ bossTier: 0, bossDefeated: false, bossHealth: bossTierStats(0).health, missions: done(...ids) });
      expect(S().missionCard).toMatchObject({ id: `mission.dragon.${id}` });
      cleanup();
    }
  });

  it('is met in a world already won by its treasure', () => {
    slay({ gameWon: true, missions: { giant: { done: true } } });
    expect(S().bossTier).toBe(1);
  });
});
