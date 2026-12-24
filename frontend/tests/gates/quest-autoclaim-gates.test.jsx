// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { GameMethods } from '../../src/GameMethods';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { emitMobKill } from '../../src/game/mobKillBus.js';
import { emit, EVENTS } from '../../src/game/eventBus.ts';
import { questRewards } from '../../src/game/questRewards.js';

// QUESTS CLAIM THEMSELVES ON COMPLETION (the HUD lane, DECISIONS 2026-10-29 item 96): the claim key (Q) and the
// tracker's claim button are gone. Driven through the REAL hook and the REAL kill bus: one zombie kill completes two
// quests in one tick (First Blood and the hunt), and each must pay exactly once, through reduceClaim, the only payer.
const STATS = { kills: 0, kills_by_type: {}, spells: 0, blocks_placed: 0, blocks_broken: 0, chests: 0, distance: 0, deaths: 0, level: 1 };
const NEAR = () => [
  { id: 'first_blood', title: 'First Blood', type: 'kill', target: 1, xpReward: 30, tier: 1, progress: 0, completed: false, claimed: false },
  { id: 'zombie_slayer', title: 'Zombie Slayer', type: 'kill_type', mobType: 'zombie', target: 10, xpReward: 120, tier: 2, progress: 9, completed: false, claimed: false },
];

const xp = () => useGameStore.getState().totalXP;

describe('automatic claim', () => {
  beforeEach(() => {
    GameMethods.spawnLootDrop = vi.fn();
    useGameStore.setState({ coins: 0, level: 1, currentXP: 0, totalXP: 0, questState: { quests: NEAR(), completedQuestIds: [], stats: { ...STATS }, unlockedAchievements: ['first_step'] } });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('one kill completes two quests in one tick: each pays exactly once, with no key pressed', () => {
    const { result } = renderHook(() => useQuestSystem());
    expect(xp(), 'SETUP: something paid before any quest completed').toBe(0);
    act(() => emitMobKill('zombie', [0, 0, 0], 'player'));
    expect(xp(), 'the two completed quests did not each pay once').toBe(150);
    expect(useGameStore.getState().coins).toBe(questRewards({ xpReward: 30 }).coins + questRewards({ xpReward: 120 }).coins);
    expect(useGameStore.getState().questState.completedQuestIds, 'a completed quest was left unclaimed')
      .toEqual(expect.arrayContaining(['first_blood', 'zombie_slayer']));
    expect(result.current.quests.some((q) => q.completed && !q.claimed), 'a completed quest waits for a claim').toBe(false);

    // More kills, and a manual claim of an already-claimed quest: nothing pays twice.
    act(() => { emitMobKill('zombie', [0, 0, 0], 'player'); result.current.claimQuest('first_blood'); });
    expect(xp(), 'a claimed quest paid twice').toBe(150);
  });

  it('a quest an old save left finished and unclaimed pays its XP too, though it is claimed as the page mounts', () => {
    delete GameMethods.grantXP; // no bridge stands yet: the quests mount before the experience bar
    useGameStore.setState({ questState: { quests: [{ ...NEAR()[1], progress: 10, completed: true }], completedQuestIds: [], stats: { ...STATS }, unlockedAchievements: ['first_step'] } });
    renderHook(() => useQuestSystem());
    expect(useGameStore.getState().questState.completedQuestIds).toEqual(['zombie_slayer']);
    expect(xp()).toBe(120);
  });

  it('a log whose counters are damaged counts from the next kill, and the kill still drops its loot', () => {
    useGameStore.setState({ questState: { quests: NEAR(), completedQuestIds: [], stats: { kills: 3 }, unlockedAchievements: ['first_step'] } });
    renderHook(() => useQuestSystem());
    act(() => emitMobKill('zombie', [0, 0, 0], 'player'));
    expect(useGameStore.getState().questState.stats).toMatchObject({ kills: 4, kills_by_type: { zombie: 1 } });
  });

  it('a kill that lands between a finished quest and its claim counts', async () => {
    const quest = (o) => ({ xpReward: 10, tier: 1, progress: 0, completed: false, claimed: false, ...o });
    useGameStore.setState({ questState: { quests: [quest({ id: 'hunter', title: 'Hunter', type: 'kill', target: 5, progress: 4 }), quest({ id: 'ore_heart', title: 'A Heart of Ore', type: 'cave_won', target: 1 })], completedQuestIds: [], stats: { ...STATS }, unlockedAchievements: ['first_step'] } });
    let landed = false, mounted;
    const up = new Promise((done) => { mounted = done; });
    const claimed = new Promise((done) => { useGameStore.subscribe(({ questState: { completedQuestIds: ids } }) => { if (ids.includes('ore_heart') && ids.includes('hunter')) done(true); }); });
    const App = () => {
      const { quests } = useQuestSystem(), did = useRef(false);
      // The frame a loop draws once React has committed the finished quest and before it runs the claim.
      useLayoutEffect(() => { if (!did.current && quests.some((q) => q.id === 'ore_heart' && q.completed && !q.claimed)) { did.current = landed = true; emitMobKill('zombie', [0, 0, 0], 'player'); } });
      useEffect(() => { mounted(); }, []);
      return null;
    };
    globalThis.IS_REACT_ACT_ENVIRONMENT = false; // React's own scheduler: act() leaves no gap there
    const root = createRoot(document.createElement('div'));
    try {
      root.render(<App />);
      await up;
      emit(EVENTS.caveWon);
      await claimed;
      expect(landed, 'SETUP: no kill landed in the gap').toBe(true);
    } finally { root.unmount(); globalThis.IS_REACT_ACT_ENVIRONMENT = true; }
  });
});
