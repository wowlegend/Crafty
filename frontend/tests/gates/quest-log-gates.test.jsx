// @vitest-environment jsdom
// The quest log at work, through the real hook, the real kill bus and the real store.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { renderHook, act, cleanup } from '@testing-library/react';
import { EVENTS, emit } from '../../src/game/eventBus.ts';
import { resetInput, setActive } from '../../src/input/inputState.ts';
import { FEATS } from '../../src/game/feats.js';
import { emitMobKill } from '../../src/game/mobKillBus.js';
import { MAX_ACTIVE_QUESTS } from '../../src/game/questClaim.js';
import { questRewards } from '../../src/game/questRewards.js';
import { GameMethods } from '../../src/GameMethods';
import { nextQuest, statsOr } from '../../src/quests/journal.js';
import { QUEST_LIST } from '../../src/quests/list.js';
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { notificationText } from '../../src/ui/notifications.js';

const quest = (o) => ({ title: o.id, xpReward: 10, tier: 1, progress: 0, completed: false, claimed: false, ...o });
const hunter = (o) => quest({ id: 'hunter', type: 'kill', target: 50, ...o });
const husks = (o) => quest({ id: 'zombie_slayer', type: 'kill_type', mobType: 'zombie', target: 50, ...o });
const seed = (quests, rest) => useGameStore.setState({ questState: { quests, completedQuestIds: [], unlockedAchievements: ['first_step'], ...rest } });
const log = () => renderHook(() => useQuestSystem()).result;
/** All in one task, as one cleave kills them. */
const kill = (type, n = 1) => act(() => { for (let i = 0; i < n; i++) emitMobKill(type, [0, 0, 0], 'player'); });
const at = (result, id) => result.current.quests.find((q) => q.id === id);
const store = () => useGameStore.getState();

beforeEach(() => {
  GameMethods.spawnLootDrop = vi.fn();
  useGameStore.setState({ coins: 0, level: 1, currentXP: 0, totalXP: 0, questState: null, questSpine: { index: 3 } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('what counts', () => {
  it('a kill counts once for "defeat so many", and for a hunt only when it is its quarry', () => {
    seed([hunter(), husks()]);
    const result = log();
    kill('spider', 4);
    expect([at(result, 'hunter').progress, at(result, 'zombie_slayer').progress]).toEqual([4, 0]);
    kill('zombie', 3);
    expect([at(result, 'hunter').progress, at(result, 'zombie_slayer').progress]).toEqual([7, 3]);
  });

  it('a Settler counts for nothing, a Boar as a Husk does', () => {
    seed([hunter()]);
    const result = log();
    kill('villager', 3);
    expect([at(result, 'hunter').progress, result.current.stats.kills]).toEqual([0, 0]);
    kill('pig');
    kill('zombie');
    expect(at(result, 'hunter').progress).toBe(2);
    expect(result.current.stats).toMatchObject({ kills: 2, kills_by_type: { zombie: 1, pig: 1 } });
  });

  it('a spell counts when it lands and not when it is cast, for a log from before that too, whichever way it was loaded', () => {
    const old = (id, o) => quest({ id, description: 'Cast spells', type: 'spell_cast', ...o });
    seed([old('spellcaster', { target: 10, progress: 3 })]);
    const result = log();
    act(() => { for (let i = 0; i < 5; i++) store().onSpellCast(); });
    expect([at(result, 'spellcaster').progress, result.current.stats.spells]).toEqual([3, 5]);
    act(() => { store().onSpellHit(); });
    expect(at(result, 'spellcaster').progress).toBe(4);
    act(() => {
      seed([old('archmage', { target: 100, progress: 40 })]);
      useGameStore.setState({ worldLoadedAt: (store().worldLoadedAt || 0) + 1 });
    });
    expect(at(result, 'archmage')).toMatchObject({ type: 'spell_hit', progress: 40, description: QUEST_LIST.find((q) => q.id === 'archmage').description });
  });

  it('a log whose counters are damaged counts from the next kill, and keeps what it does not know', () => {
    seed([hunter()], { stats: { kills: 24, spells: 'many', kills_by_type: ['zombie'], later: 5 } });
    const result = log();
    kill('zombie');
    expect(result.current.stats).toMatchObject({ kills: 25, spells: 0, level: 1, kills_by_type: { zombie: 1 }, later: 5 });
    expect(result.current.unlockedAchievements).toContain('serial_killer');
    for (const none of [null, 5, 'stats', []]) expect(statsOr(none).kills).toBe(0);
  });
});

describe('what is paid', () => {
  it('its XP, its coins and its item, once, with no key pressed, for two quests that one kill finishes', () => {
    const add = vi.spyOn(store(), 'addToInventory');
    seed([hunter({ target: 1, xpReward: 30, itemReward: { item: 'Iron Sword', count: 1 } }), husks({ target: 10, progress: 9, xpReward: 120 })]);
    const result = log();
    kill('zombie');
    expect([store().totalXP, store().coins]).toEqual([150, questRewards({ xpReward: 30 }).coins + questRewards({ xpReward: 120 }).coins]);
    expect(store().coins).toBeGreaterThan(0);
    expect(add).toHaveBeenCalledWith('Iron Sword', 1);
    expect(store().questState.completedQuestIds).toEqual(expect.arrayContaining(['hunter', 'zombie_slayer']));
    kill('zombie');
    act(() => result.current.claimQuest('hunter'));
    expect(store().totalXP).toBe(150);
    expect(result.current.quests).toHaveLength(MAX_ACTIVE_QUESTS);
  });

  it('one an old save left finished pays as the page mounts', () => {
    seed([husks({ target: 10, progress: 10, completed: true, xpReward: 120 })]);
    log();
    expect([store().totalXP, store().questState.completedQuestIds]).toEqual([120, ['zombie_slayer']]);
  });

  it('a kill that lands between a finished quest and its claim counts', async () => {
    seed([hunter({ target: 5, progress: 4 }), quest({ id: 'ore_heart', type: 'cave_won', target: 1 })]);
    let landed = false, mounted;
    const up = new Promise((done) => { mounted = done; });
    const claimed = new Promise((done) => { useGameStore.subscribe(({ questState }) => { if (['ore_heart', 'hunter'].every((id) => questState?.completedQuestIds.includes(id))) done(true); }); });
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

  it('there is always another: when all of them are done, bounties, each longer and better paid', () => {
    const done = new Set(QUEST_LIST.map((q) => q.id)), bounties = [];
    for (let i = 0; i < 3; i++) { bounties.push(nextQuest(done, [])); done.add(bounties[i].id); }
    expect(bounties.map((q) => q.id)).toEqual(['bounty_0', 'bounty_1', 'bounty_2']);
    expect(bounties[1].target).toBeGreaterThan(bounties[0].target);
    expect(bounties[1].xpReward).toBeGreaterThan(bounties[0].xpReward);
  });
});

describe('the marks', () => {
  const told = (result) => result.current.notifications.filter((n) => n.type === 'achievement').map((n) => notificationText(n));
  const use = (verb, n = 1) => act(() => { for (let i = 0; i < n; i++) emit(EVENTS.verbUsed, verb); });

  it('each is told once, however many kills one blow makes', () => {
    vi.useFakeTimers();
    useGameStore.setState({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true });
    setActive(true);
    try {
      const result = log(), all = [];
      kill('zombie', 25);
      expect(result.current.stats.kills).toBe(25);
      // One after the other: no more than two lines are up at a time (ui/useNotices.ts).
      for (let s = 0, was = []; s < 25; s++) { const now = told(result); all.push(...now.filter((x) => !was.includes(x))); was = now; act(() => { vi.advanceTimersByTime(1000); }); }
      expect(all).toEqual([expect.stringMatching(/Warrior/), expect.stringMatching(/Serial Slayer/)]);
    } finally { vi.useRealTimers(); resetInput(); }
  });

  it('a verb used so many times earns its own, a broken siege its own, and dying none', () => {
    const result = log();
    const has = (id) => result.current.unlockedAchievements.has(id);
    use('dodge', 9);
    expect(has('feat_dodge')).toBe(false);
    use('dodge');
    expect(has('feat_dodge')).toBe(true);
    for (const v of ['perfectDodge', 'grab', 'snare', 'roar', 'break']) use(v);
    act(() => emit(EVENTS.siegeBroken, 1, 7));
    for (const id of ['feat_perfect', 'feat_grab', 'feat_snare', 'feat_roar', 'feat_imbue', 'feat_siege']) expect(has(id), id).toBe(true);
    expect(has('feat_heavy')).toBe(false);
    expect(store().questState.stats.verbs.dodge).toBe(10);
    const before = result.current.unlockedAchievements.size;
    act(() => { for (let i = 0; i < 5; i++) store().onPlayerDeath(); });
    expect([result.current.stats.deaths, result.current.unlockedAchievements.size]).toEqual([5, before]);
    expect(result.current.achievements.slice(0, FEATS.length)).toEqual(FEATS);
  });
});
