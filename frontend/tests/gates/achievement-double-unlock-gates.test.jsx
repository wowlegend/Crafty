// @vitest-environment jsdom
// An achievement is told once, however many kills one blow makes: they are all counted before React draws again. The real hook and the real kills.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { emitMobKill } from '../../src/game/mobKillBus.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { notificationText } from '../../src/ui/notifications.js';

describe('achievements unlock exactly once per batch', () => {
  beforeEach(() => {
    // The hook MIRRORS its state into the store, and the store is a module singleton -- so without this a
    // later case starts with the earlier case's achievements already unlocked and silently checks nothing.
    useGameStore.setState({ questState: null, questSpine: { index: 3 } }); // nothing is announced over the first night's story
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  /** Kill `n` mobs inside ONE synchronous task — a cleave, a chain arc, a zone tick. */
  const killBatch = (n) => act(() => {
    for (let i = 0; i < n; i++) emitMobKill('zombie', [0, 0, 0], 'player');
  });

  /** The achievements' notices only: the kill completes a quest too, which has a fanfare of its own. */
  const unlockToasts = (result) => (result.current.notifications || []).filter((n) => n.type === 'achievement');

  it('a cleave that kills two mobs announces Warrior ONCE', () => {
    const { result } = renderHook(() => useQuestSystem());
    expect(result.current, 'the hook did not mount, so this test proves nothing').toBeTruthy();
    killBatch(2);
    const unlocks = unlockToasts(result);
    expect(unlocks.length, `the same achievement announced itself ${unlocks.length} times in one batch`).toBe(1);
    expect(notificationText(unlocks[0])).toMatch(/Warrior/);
  });

  it('and it announces at all — the presence control for the assertion above', () => {
    const { result } = renderHook(() => useQuestSystem());
    killBatch(1);
    expect(unlockToasts(result).length, 'no achievement unlocked at all').toBe(1);
  });

  it('a five-mob zone tick still announces once, not five times', () => {
    const { result } = renderHook(() => useQuestSystem());
    killBatch(5);
    expect(unlockToasts(result).length).toBe(1);
  });

  it('crossing TWO thresholds in one batch announces both, once each', () => {
    // 25 kills crosses Warrior and Serial Slayer. The guard must dedupe per achievement, not latch the
    // whole system shut after the first unlock of a batch.
    const { result } = renderHook(() => useQuestSystem());
    killBatch(25);
    const unlocks = unlockToasts(result);
    expect(unlocks.length, 'two distinct thresholds should announce twice').toBe(2);
    expect(new Set(unlocks.map((u) => notificationText(u))).size, 'the same achievement was announced twice').toBe(2);
  });

  it('the stats keep counting correctly across a batch — the fix must not lose kills', () => {
    const { result } = renderHook(() => useQuestSystem());
    killBatch(4);
    expect(result.current.stats.kills, 'a batch of four kills did not all land').toBe(4);
  });
});
