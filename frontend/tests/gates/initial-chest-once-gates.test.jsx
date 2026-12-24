// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('the first chest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.setState({ playerPosition: { x: 0, y: 60, z: 0 }, getMobGroundLevel: () => 64, addNotification: () => {} });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('is there once: opened, taken and gone, no other comes in its place for a player who stands and waits', () => {
    const { result } = renderHook(() => useTreasureChests());
    expect(result.current.chests).toHaveLength(1);
    act(() => { result.current.openChest(result.current.chests[0].id); });
    act(() => { vi.advanceTimersByTime(5001); });
    expect(result.current.chests).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(result.current.chests).toHaveLength(0);
  });
});
