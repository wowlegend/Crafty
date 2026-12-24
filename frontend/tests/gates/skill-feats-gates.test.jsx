// @vitest-environment jsdom
//
// THE SKILL FEATS: the Journal's feats unlock from the verbs the player uses, through the real quest hook and the real
// event bus (the frame loop emits verbUsed the moment a verb goes out), and dying pays nothing any more.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { EVENTS, emit } from '../../src/game/eventBus.js';
import { FEATS } from '../../src/game/feats.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('skill feats', () => {
  beforeEach(() => useGameStore.setState({ questState: null }));
  afterEach(() => cleanup());

  const use = (verb, n = 1) => act(() => { for (let i = 0; i < n; i++) emit(EVENTS.verbUsed, verb); });

  it('ten dodges unlock Light on Your Feet, nine do not', () => {
    const { result } = renderHook(() => useQuestSystem());
    use('dodge', 9);
    expect(result.current.unlockedAchievements.has('feat_dodge')).toBe(false);
    use('dodge');
    expect(result.current.unlockedAchievements.has('feat_dodge')).toBe(true);
    expect(result.current.stats.verbs.dodge).toBe(10);
  });

  it('one use of each Aspect and one perfect dodge unlock their feats, and a broken siege Held the Hearth', () => {
    const { result } = renderHook(() => useQuestSystem());
    for (const v of ['perfectDodge', 'grab', 'snare', 'roar', 'break']) use(v);
    act(() => emit(EVENTS.siegeBroken, 1, 7));
    for (const id of ['feat_perfect', 'feat_grab', 'feat_snare', 'feat_roar', 'feat_imbue', 'feat_siege']) {
      expect(result.current.unlockedAchievements.has(id), id).toBe(true);
    }
    expect(result.current.unlockedAchievements.has('feat_heavy')).toBe(false);
  });

  it('the feats are listed in the Journal, first, and dying unlocks nothing', () => {
    const { result } = renderHook(() => useQuestSystem());
    const ids = result.current.achievements.map((a) => a.id);
    expect(ids.slice(0, FEATS.length)).toEqual(FEATS.map((f) => f.id));
    expect(ids).not.toContain('survivor');
    const before = result.current.unlockedAchievements.size;
    act(() => { for (let i = 0; i < 5; i++) useGameStore.getState().onPlayerDeath(); });
    expect(result.current.stats.deaths, "the deaths were not counted, so this proves nothing").toBe(5);
    expect(result.current.unlockedAchievements.size).toBe(before);
  });

  it('the verb counts persist through the store mirror', () => {
    renderHook(() => useQuestSystem());
    use('heavy', 3);
    expect(useGameStore.getState().questState.stats.verbs.heavy).toBe(3);
  });
});
