// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useQuestSystem, QUEST_LIST } from '../../src/QuestSystem.jsx';
import { GameMethods } from '../../src/GameMethods';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { emitMobKill } from '../../src/game/mobKillBus.ts';
import { BEATS, isGateKill } from '../../src/night/questSpine.ts';

// THE FIRST KILL PAYS ONCE. The quest spine's gate beat (Old Pike: cut down the first horror at the gate) is met by the
// first hostile the player kills and pays on its hand-in. A counter quest beside it that a single kill completes (the
// retired First Blood) paid the same kill a second time. Driven through the real quest hook and the real kill bus, from
// a fresh world: the first kill completes no bounty, so the gate beat is its one payer.
describe('the first kill', () => {
  beforeEach(() => {
    GameMethods.grantXP = vi.fn();
    GameMethods.spawnLootDrop = vi.fn();
    useGameStore.setState({ coins: 0, questState: null });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('is paid by the gate beat alone: a fresh world\'s first kill completes no bounty', () => {
    expect(BEATS[0], 'SETUP: the story no longer opens on a kill').toMatchObject({ id: 'gate', on: 'kill' });
    expect(isGateKill('zombie', 'player'), 'SETUP: a zombie the player kills no longer meets the gate').toBe(true);
    const { result } = renderHook(() => useQuestSystem());
    expect(result.current.quests.length, 'SETUP: a fresh world offers no quest').toBeGreaterThan(0);
    act(() => emitMobKill('zombie', [0, 0, 0], 'player'));
    expect(result.current.stats.kills, 'SETUP: the kill never reached the quest hook').toBe(1);
    const paid = GameMethods.grantXP.mock.calls.filter((c) => c[1] === 'Quest Reward');
    expect(paid, 'a bounty paid the kill the gate beat pays').toEqual([]);
    expect(result.current.quests.filter((q) => q.completed).map((q) => q.id), 'a bounty completed on the first kill').toEqual([]);
  });

  it('no authored bounty asks for a single kill of any kind', () => {
    const single = QUEST_LIST.filter((q) => (q.type === 'kill' || q.type === 'kill_type') && q.target <= 1).map((q) => q.id);
    expect(single, 'a bounty asks for the one kill the gate beat pays').toEqual([]);
  });
});
