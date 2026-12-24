// @vitest-environment jsdom
// The first chest comes once, not whenever the board is empty: open it, wait five seconds and open the next would pay forever.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('the initial chest spawns ONCE per session, not once per empty board', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.setState({
      playerPosition: { x: 0, y: 60, z: 0 },
      getMobGroundLevel: () => 64,
      addNotification: () => {},
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('spawns exactly one chest on mount — the positive control', () => {
    const { result } = renderHook(() => useTreasureChests());
    expect(result.current.chests.length).toBe(1);
  });

  it('does NOT respawn after the player OPENS the only chest — the farm', () => {
    const { result } = renderHook(() => useTreasureChests());
    const first = result.current.chests[0];
    expect(first, 'no chest to open — the control failed, so nothing below means anything').toBeDefined();

    act(() => { result.current.openChest(first.id); });
    act(() => { vi.advanceTimersByTime(5001); }); // the removal timeout fires; board -> 0

    expect(
      result.current.chests.length,
      'a chest respawned after the opened one was removed — open, loot, wait 5s, repeat, forever'
    ).toBe(0);
  });
});
