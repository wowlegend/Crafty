// @vitest-environment jsdom
import { woundDragon } from '../_support/woundDragon.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossHide, bossCombat, FIGHT_M, resetBossCombat } from '../../src/game/bossCombat.js';
import { setFriends } from '../../src/net/players.ts';
import { setNetRole } from '../../src/net/role.ts';
import React from 'react';
import { renderHook, render, cleanup, act } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { LEAVES_MS, useBossSystem } from '../../src/dragon/encounter.ts';
import { BOSS_CONFIG } from '../../src/game/bossConfig.js';
import { tIn } from '../../src/i18n/i18n.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { notificationText } from '../../src/ui/notifications.js';
import { makeDragonLoader, makeLazyDragon, DRAGON_RETRIES, DRAGON_RETRY_MS } from '../../src/dragon/loader.ts';
import { RETURN_NIGHTS } from '../../src/game/bossTier.js';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

// The dragon's calls go to the notification channel: what the hook sent, as the toast stack shows it in English.
const notices = () => (useGameStore.getState().addNotification?.mock?.calls ?? [])
  .map(([key, , o]) => notificationText({ key, vars: o?.vars }, (k, v) => tIn('en', k, v)));

// A-bis B2g — the half that the store round-trip CANNOT prove.
//
// tests/saves/old-saves.test.jsx shows the encounter reaches the save and comes back in the store.
// That is only half the fix: `useBossSystem` held its own React copy seeded from `BOSS_CONFIG.health`, so
// the store could restore 35 HP perfectly and the player would still be shown — and would still have to
// chew through — a full 700 HP dragon. The store test stays green through that, because nothing in it
// renders the hook.
//
// So this mounts the real hook against a restored store and asserts what the player is actually handed.
const MAX = BOSS_CONFIG.health;

describe('B2g — the hook is seeded from the RESTORED store, not from the config', () => {
  beforeEach(() => {
    resetBossCombat(bossCombat); // the dragon's body, which does it, is not mounted here
    useGameStore.setState({ bossHealth: MAX, bossActive: false, bossDefeated: false, gameWon: false, addNotification: vi.fn() });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hands the player back the dragon at the HP they left it at', () => {
    useGameStore.setState({ bossHealth: 35, bossActive: true, bossDefeated: false });
    const { result } = renderHook(() => useBossSystem(9));
    expect(useGameStore.getState().bossHealth).toBe(35);
    expect(result.current.bossActive).toBe(true);
  });

  it('seeds the PHASE from that health, so mounting mid-fight announces nothing', () => {
    // The phase effect fires a banner on every change. Seeded at 0 while HP says phase 2, mounting would
    // announce the third phase — a transition the player passed before they quit.
    useGameStore.setState({ bossHealth: MAX * 0.17, bossActive: true, bossDefeated: false });
    const { result } = renderHook(() => useBossSystem(9));
    expect(result.current.bossPhase).toBe(2);
    expect(notices()).toEqual([]);
  });

  it('still announces a phase change that happens DURING play', () => {
    // The seeding must not be achieved by muting the banner outright — this is the false-positive canary
    // for the assertion above.
    useGameStore.setState({ bossHealth: MAX, bossActive: true, bossDefeated: false });
    const { result, rerender } = renderHook(() => useBossSystem(9));
    expect(result.current.bossPhase).toBe(0);
    act(() => woundDragon(result.current.damageBoss, MAX * 0.5));
    rerender();
    expect(result.current.bossPhase).toBe(1);
    expect(notices()).toEqual([expect.stringMatching(/It is wounded/)]);
    // One of the dragon's calls: the encounter column shows it in the boss bar's line before any other notice.
    expect(useGameStore.getState().addNotification.mock.calls.map(([, type, o]) => [type, o?.boss])).toEqual([['danger', true]]);
  });

  it('on a friend\'s screen it arrives with its call when it is whole, and comes back wounded without one', () => {
    setNetRole('guest');
    try {
      const { rerender } = renderHook(() => useBossSystem(9));
      const comes = (health) => { act(() => useGameStore.setState({ bossHealth: health, bossActive: true })); rerender(); };
      comes(MAX);
      const called = notices().length;
      expect(called).toBe(1);
      act(() => useGameStore.setState({ bossActive: false }));
      comes(MAX * 0.8);
      expect(notices()).toHaveLength(called);
    } finally { setNetRole('solo'); }
  });

  it('mounts a fresh encounter at full health when nothing was restored', () => {
    const { result } = renderHook(() => useBossSystem(1));
    expect(useGameStore.getState().bossHealth).toBe(MAX);
    expect(result.current.bossActive).toBe(false);
    expect(result.current.bossPhase).toBe(0);
  });

  it('mounts a defeated dragon as defeated, so it cannot be re-fought', () => {
    useGameStore.setState({ bossHealth: 0, bossActive: false, bossDefeated: true });
    const { result } = renderHook(() => useBossSystem(9));
    expect(result.current.bossDefeated).toBe(true);
    expect(result.current.bossActive).toBe(false);
  });

  it('mirrors the live fight back into the store, so the next save is current', () => {
    // The mirror is what makes the round-trip test upstream meaningful in real play: without it the store
    // holds whatever was loaded and the save writes stale HP.
    useGameStore.setState({ bossHealth: MAX, bossActive: true, bossDefeated: false });
    const { result, rerender } = renderHook(() => useBossSystem(9));
    act(() => woundDragon(result.current.damageBoss, 200));
    rerender();
    expect(useGameStore.getState().bossHealth).toBe(MAX - 200);
  });
});

// DECISIONS 2026-10-30 item 121: a dragon chunk that never loads SUSPENDS the fight (dragon/loader.ts gives up and
// calls the store's suspendBossEncounter). The bar, music and mood end with bossActive; the HP stays, the save mirror
// keeps it, and the lair re-arms: walking back in resumes the same fight at the same HP. The fight here is woken by an
// arrival and the player levels up during it, so the arrival poll's effect has re-run while the dragon was up and
// returned before arming an interval: only a re-arm can wake the fight again.
describe('a suspended encounter keeps its HP and re-arms the lair', () => {
  const lair = blightHeartSite();
  const away = { x: lair.x + 400, y: 40, z: lair.z };
  const atLair = { x: lair.x, y: 40, z: lair.z };
  beforeEach(() => {
    resetBossCombat(bossCombat); // the dragon's body, which does it, is not mounted here
    vi.useFakeTimers();
    useGameStore.setState({ bossHealth: MAX, bossActive: false, bossDefeated: false, bossTier: 0, gameWon: false,
      hitstopUntil: 0, hitstopStart: 0, getMobGroundLevel: null, addNotification: vi.fn(),
      playerPosition: atLair });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('suspend: inactive, the same HP in the hook and the store; the next arrival resumes it at that HP', () => {
    const hook = renderHook(({ l }) => useBossSystem(l), { initialProps: { l: 9 } });
    act(() => { vi.advanceTimersByTime(1600); });
    expect(hook.result.current.bossActive, 'SETUP: the arrival did not wake the dragon').toBe(true);
    act(() => woundDragon(hook.result.current.damageBoss, (MAX - 300)));
    hook.rerender({ l: 10 });
    expect(useGameStore.getState().bossHealth).toBe(300);
    expect(typeof useGameStore.getState().suspendBossEncounter, 'the give-up path is not published on the store').toBe('function');
    act(() => useGameStore.setState({ playerPosition: away }));
    act(() => useGameStore.getState().suspendBossEncounter());
    hook.rerender({ l: 10 });
    expect(hook.result.current.bossActive).toBe(false);
    expect(useGameStore.getState().bossHealth).toBe(300);
    expect(useGameStore.getState().bossActive).toBe(false);
    expect(useGameStore.getState().bossHealth).toBe(300);
    // Away from the lair the poll waits; at the lair it wakes the SAME fight.
    act(() => { vi.advanceTimersByTime(3200); });
    expect(hook.result.current.bossActive, 'woke away from the lair').toBe(false);
    act(() => useGameStore.setState({ playerPosition: atLair }));
    act(() => { vi.advanceTimersByTime(1600); });
    hook.rerender({ l: 10 });
    expect(hook.result.current.bossActive, 'the lair did not re-arm after the suspend').toBe(true);
    expect(useGameStore.getState().bossHealth).toBe(300);
  });
});

it('whoever comes to the lair too early is told that the dragon sleeps and until when, once for each arrival; for a friend who is strong enough it wakes', () => {
  vi.useFakeTimers();
  const lair = blightHeartSite();
  const at = (m) => act(() => { useGameStore.setState({ playerPosition: { x: lair.x + m, y: 40, z: lair.z } }); vi.advanceTimersByTime(3200); });
  useGameStore.setState({ bossHealth: MAX, bossActive: false, bossDefeated: false, bossTier: 0, isAlive: true, hitstopUntil: 0, hitstopStart: 0, getMobGroundLevel: null, addNotification: vi.fn() });
  try {
    at(400);
    renderHook(({ l }) => useBossSystem(l), { initialProps: { l: 3 } });
    at(400);
    expect(notices()).toEqual([]);
    at(0); at(30); at(0);
    expect(notices(), 'silence, or the same line again at every step').toEqual([expect.stringMatching(/asleep.*level 5/)]);
    at(400);
    setFriends([{ id: 2, x: lair.x, y: 40, z: lair.z, alive: true, level: 4 }]);
    act(() => { vi.advanceTimersByTime(3200); });
    expect([notices().length, useGameStore.getState().bossActive], 'a friend there reads it on their own page').toEqual([1, false]);
    setFriends([{ id: 2, x: lair.x, y: 40, z: lair.z, alive: true, level: 9 }]);
    act(() => { vi.advanceTimersByTime(3200); });
    expect(useGameStore.getState().bossActive).toBe(true);
  } finally { setFriends([]); cleanup(); vi.useRealTimers(); useGameStore.setState({ bossActive: false }); }
});

// THE FIGHT IS HELD AT ITS LAIR. It used to follow a fallen player to where they rose: a boss bar, a black sky and lava at
// their feet a kilometre from the lair, and no shrine to be lit until it was dead.
describe('a dragon with nobody left to fight goes back to its lair', () => {
  const lair = blightHeartSite();
  const at = (m, extra = {}) => act(() => useGameStore.setState({ playerPosition: { x: lair.x + m, y: 40, z: lair.z }, ...extra }));
  const pass = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  const said = () => useGameStore.getState().addNotification.mock.calls.map(([k]) => k);
  const encounter = () => { const s = useGameStore.getState(); return { active: s.bossActive, health: s.bossHealth, sky: s.dangerLevel }; };
  beforeEach(() => {
    resetBossCombat(bossCombat);
    vi.useFakeTimers();
    useGameStore.setState({ bossHealth: MAX, bossActive: false, bossDefeated: false, bossTier: 0, gameWon: false, isAlive: true,
      hitstopUntil: 0, hitstopStart: 0, getMobGroundLevel: null, addNotification: vi.fn() });
    at(0);
    renderHook(() => useBossSystem(9));
    pass(1600);
    act(() => woundDragon(useGameStore.getState().damageBoss, (MAX - 300)));
    expect(encounter(), 'SETUP: the fight is not on').toEqual({ active: true, health: 300, sky: 2 });
    pass(3000); // the wake's freeze
    useGameStore.getState().addNotification.mockClear();
  });
  afterEach(() => { cleanup(); setFriends([]); useGameStore.setState({ isAlive: true }); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('the player falls: the fight is over behind YOU DIED, the wounds kept, and the walk back in goes on with it', () => {
    act(() => useGameStore.setState({ isAlive: false }));
    pass(LEAVES_MS - 1000);
    expect(useGameStore.getState().bossActive, 'it gave the fight up at once').toBe(true);
    pass(2000);
    expect(encounter()).toEqual({ active: false, health: 300, sky: 0 });
    expect(said()).toEqual(['notice.dragonLeaves']);
    at(900, { isAlive: true });
    pass(3200);
    at(0);
    pass(1600);
    expect(encounter()).toEqual({ active: true, health: 300, sky: 2 });
    expect(said(), 'the same fight was announced again').not.toContain('notice.bossAwakens');
  });

  it('the player runs off, wherever the dragon is by then: over; a few seconds outside and back: not', () => {
    at(FIGHT_M + 5);
    pass(LEAVES_MS - 2000);
    at(FIGHT_M - 5);
    pass(LEAVES_MS * 2);
    expect(useGameStore.getState().bossActive).toBe(true);
    at(FIGHT_M + 5);
    pass(LEAVES_MS + 1000);
    expect(encounter()).toEqual({ active: false, health: 300, sky: 0 });
  });

  it('a friend still standing at the lair keeps it there, until they turn to another page', () => {
    const friend = { id: 1, self: false, alive: true, x: lair.x + 20, y: 40, z: lair.z };
    setFriends([friend]);
    act(() => useGameStore.setState({ isAlive: false }));
    pass(LEAVES_MS * 2);
    expect(useGameStore.getState().bossActive).toBe(true);
    friend.away = true;
    pass(LEAVES_MS + 1000);
    expect(useGameStore.getState().bossActive).toBe(false);
  });
});

// A GIVE-UP WITH THE PLAYER STILL AT THE LAIR. A tab left open across a deploy 404s the dragon's old chunk on every try,
// and the player is standing where the fight woke. The lair stays disarmed until they walk out of it, so the chunk is
// fetched again only on a new arrival (its retries bounded per arrival, never on a timer), and a resumed fight skips
// the entrance it already played. Mounted through the real LazyDragon over a loader that always fails, with the give-up
// wired to the store as the game wires it.
describe('a give-up at the lair leaves the player standing in a quiet lair', () => {
  const lair = blightHeartSite();
  const away = { x: lair.x + 400, y: 40, z: lair.z };
  const atLair = { x: lair.x, y: 40, z: lair.z };
  const real = {};
  let importer;
  const count = (key) => useGameStore.getState().addNotification.mock.calls.filter(([k]) => k === key).length;
  const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  // `failFor` loads that 404 before the chunk serves (a fix deployed while the player was away): Infinity never serves.
  const mountFight = (failFor = Infinity) => {
    importer = vi.fn(() => (importer.mock.calls.length <= failFor ? Promise.reject(new Error('404')) : Promise.resolve({ Dragon: () => null })));
    const Dragon = makeLazyDragon(makeDragonLoader(importer), {
      notify: (key) => useGameStore.getState().addNotification(key, 'warning'),
      onGiveUp: () => useGameStore.getState().suspendBossEncounter?.(),
    });
    const Fight = () => (useBossSystem(9).bossActive ? <Dragon /> : null);
    return render(<Fight />);
  };
  beforeEach(() => {
    resetBossCombat(bossCombat); // the dragon's body, which does it, is not mounted here
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = useGameStore.getState();
    for (const k of ['triggerHitstop', 'triggerCameraShake', 'triggerBloomSpike']) real[k] = s[k];
    useGameStore.setState({ bossHealth: MAX, bossActive: false, bossDefeated: false, bossTier: 0, gameWon: false,
      hitstopUntil: 0, hitstopStart: 0, getMobGroundLevel: null, addNotification: vi.fn(),
      triggerHitstop: vi.fn(), triggerCameraShake: vi.fn(), triggerBloomSpike: vi.fn(), playerPosition: atLair });
  });
  afterEach(() => { cleanup(); useGameStore.setState(real); vi.useRealTimers(); vi.restoreAllMocks(); });

  /** Wake the fight at the lair, wound it to 300 HP, and run its chunk to the give-up. */
  const toGiveUp = async (failFor) => {
    mountFight(failFor);
    await tick(1600);
    expect(useGameStore.getState().bossActive, 'SETUP: the arrival did not wake the dragon').toBe(true);
    expect(count('notice.bossAwakens'), 'SETUP: the instrument does not see the entrance').toBe(1);
    await act(async () => { woundDragon(useGameStore.getState().damageBoss, (MAX - 300)); });
    for (let i = 0; i <= DRAGON_RETRIES && count('notice.dragonLoadGaveUp') === 0; i++) await tick(DRAGON_RETRY_MS + 100);
    expect(count('notice.dragonLoadGaveUp'), 'SETUP: the failing chunk never gave up').toBe(1);
    expect(importer, 'SETUP: the first load and its retries').toHaveBeenCalledTimes(1 + DRAGON_RETRIES);
  };

  // Six minutes, the length of the probe that found a lair re-armed by a timer at 70 s (REVIEW:w3b:give-up-gate-gaps):
  // a minute's stand passed that build. Three give-up cycles (each a load and its retries) fit in it many times over.
  const STAND_S = 360;
  it('standing still six minutes after the give-up: no second wake, no further fetch, one entrance, one give-up', async () => {
    await toGiveUp();
    expect(STAND_S * 1000, 'SETUP: the stand is shorter than three give-up cycles').toBeGreaterThan(3 * (1 + DRAGON_RETRIES) * DRAGON_RETRY_MS);
    const woke = [];
    for (let s = 0; s < STAND_S; s++) { await tick(1000); if (useGameStore.getState().bossActive) woke.push(s); }
    expect(woke, 'the fight woke again with the player still standing at the lair').toEqual([]);
    expect(importer, 'the chunk was fetched again with no new arrival').toHaveBeenCalledTimes(1 + DRAGON_RETRIES);
    expect(count('notice.bossAwakens'), 'the entrance played again').toBe(1);
    expect(useGameStore.getState().triggerHitstop, 'the entrance froze the world again').toHaveBeenCalledTimes(1);
    expect(count('notice.dragonLoadGaveUp')).toBe(1);
    expect(useGameStore.getState().bossHealth).toBe(300);
  });

  it('walking out and back in resumes the same fight at the same HP, fetches the chunk again, and plays no entrance', async () => {
    await toGiveUp();
    await act(async () => { useGameStore.setState({ playerPosition: away }); });
    await tick(1600);
    expect(useGameStore.getState().bossActive, 'woke away from the lair').toBe(false);
    await act(async () => { useGameStore.setState({ playerPosition: atLair }); });
    await tick(1600);
    expect(useGameStore.getState().bossActive, 'the lair did not re-arm after the player walked out and back').toBe(true);
    expect(useGameStore.getState().bossHealth).toBe(300);
    expect(importer.mock.calls.length, 'the return did not try the chunk again').toBeGreaterThan(1 + DRAGON_RETRIES);
    expect(count('notice.bossAwakens'), 'the resumed fight played its entrance again').toBe(1);
    expect(useGameStore.getState().triggerHitstop, 'the resumed fight froze the world again').toHaveBeenCalledTimes(1);
  });

  it('a fight resumed quietly, then killed, plays its entrance when the dragon returns', async () => {
    // Its chunk serves from the walk back in: the resumed fight loads and can be killed.
    await toGiveUp(1 + DRAGON_RETRIES);
    await act(async () => { useGameStore.setState({ playerPosition: away }); });
    await tick(1600);
    await act(async () => { useGameStore.setState({ playerPosition: atLair }); });
    await tick(1600);
    expect(useGameStore.getState().bossActive, 'SETUP: the walk back in did not resume the fight').toBe(true);
    expect(count('notice.bossAwakens'), 'SETUP: the resume played an entrance').toBe(1);
    await act(async () => { woundDragon(useGameStore.getState().damageBoss, 300); });
    await tick(5000);
    const s = useGameStore.getState();
    expect([s.bossDefeated, s.bossTier], 'SETUP: the kill did not land').toEqual([true, 1]);
    await act(async () => { useGameStore.setState({ nightCount: s.bossKillNight + RETURN_NIGHTS }); });
    await tick(3200);
    expect(count('notice.bossReturns'), 'SETUP: the return was never due').toBe(1);
    expect(useGameStore.getState().bossActive, 'the returned dragon did not wake at the lair').toBe(true);
    expect(count('notice.bossAwakens'), 'the return after a quiet resume played no entrance').toBe(2);
  });
});
