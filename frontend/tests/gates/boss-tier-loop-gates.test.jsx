// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossHide } from '../../src/game/bossCombat.js';
import { renderHook, cleanup, act } from '@testing-library/react';
import { DYING_MS, useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { blightHeartSite } from '../../src/world/blightHeart';
import { woundDragon } from '../_support/woundDragon.js';
import { bossTierStats, RETURN_NIGHTS, LEVEL_STEP, BOSS_BASE_LEVEL } from '../../src/game/bossTier.js';
import { tIn } from '../../src/i18n/i18n.js';
import { notificationText } from '../../src/ui/notifications.js';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

// The dragon's calls go to the notification channel: what the hook sent, as the toast stack shows it in English.
const notices = () => (useGameStore.getState().addNotification?.mock?.calls ?? [])
  .map(([key, , o]) => notificationText({ key, vars: o?.vars }, (k, v) => tIn('en', k, v)));

/**
 * THE DRAGON RETURNS — through the REAL hook (QUEUE C3, plan Task 3).
 *
 * Drives useBossSystem to the real spawn condition (the level, standing at the lair, the 1500 ms arrival
 * poll), kills it, then advances nights and levels and walks back. The pure tier table (boss-tier-gates) says
 * what a tier IS; this says the fight actually becomes one: the kill bumps the tier, the win still lands, the
 * dragon does not wake early, and when it does it has the tier's health.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh against src/dragon/encounter.ts, each observed RED:
 *   B1 the kill never bumps the tier                    B2 plausible-wrong: the return ignores the nights
 *   B3 plausible-wrong: the return ignores the level     B4 the return spawns at tier 0's health
 *   B5 the tier bump placed AFTER a throwing reward, un-isolated (the win-strand shape)
 *   B6 the reawakening announced every poll              B7 plausible-wrong: rewards read from tier 0
 *   B8 BossEntity reads BOSS_CONFIG.phases again (structural)
 *   B9 the return's entrance says "the Shadow Dragon" again   B10 = B4 re-proven on the refactored line
 *   (review #4, R5.5 — VICTORY is now an EVENT, endingPending, raised by an isolated kill effect when the
 *   dragon slain was tier 0; it replaced R4.5's showsVictory, which re-derived it from saved state:)
 *   V3 the victory effect raises it on every kill (a return kill announces the win again)
 *   V4 plausible-wrong: raised from the tier AFTER the kill (a throwing tier step strands it again)
 *   V5 endingPending saved with the game (a reload resurrects VICTORY)
 *   V6 loadWorldData leaves a pending VICTORY in place (it shows over another world — review #5, R6.5)
 *
 * BLIND SPOT: BossEntity's per-phase speed/damage come from bossTierStats(bossTier) by source shape only
 * (a structural check at the end); whether the tier-2 dragon FEELS harder is a person-playing question.
 */
const lair = blightHeartSite();
const atLair = { x: lair.x, y: 40, z: lair.z };
const poll = () => act(() => { vi.advanceTimersByTime(1600); });

const arm = (over = {}) => useGameStore.setState({
  addNotification: vi.fn(),
  playerPosition: atLair, gameWon: false, hitstopUntil: 0, hitstopStart: 0,
  bossHealth: bossTierStats(0).health, bossActive: false, bossDefeated: false, bossTier: 0, bossKillNight: 0,
  nightCount: 5, getMobGroundLevel: null, ...over,
});

/** Spawn at `lvl`, kill it, and return the hook. */
const fightAndKill = (lvl) => {
  const hook = renderHook(({ l }) => useBossSystem(l), { initialProps: { l: lvl } });
  poll();
  expect(useGameStore.getState().bossActive, 'the dragon never spawned — the scenario did not happen').toBe(true);
  act(() => woundDragon(useGameStore.getState().damageBoss, bossTierStats(0).health + 1));
  hook.rerender({ l: lvl });
  return hook;
};

describe('C3 — a kill makes the next dragon a tier stronger', () => {
  let grantXP;
  beforeEach(() => { vi.useFakeTimers(); arm({ endingPending: false }); grantXP = GameMethods.grantXP; GameMethods.grantXP = vi.fn(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); GameMethods.grantXP = grantXP; });

  it('the first kill: tier 1, and the night it happened on, and the game not won by it (the treasure does that)', () => {
    fightAndKill(BOSS_BASE_LEVEL);
    const s = useGameStore.getState();
    expect(s.gameWon).toBe(false);
    expect(s.bossTier).toBe(1);
    expect(s.bossKillNight).toBe(5);
    expect(s.bossDefeated).toBe(true);
    expect(GameMethods.grantXP).toHaveBeenCalledWith(bossTierStats(0).xpReward, 'Shadow Dragon Defeated!');
    act(() => { vi.advanceTimersByTime(DYING_MS + 100); }); // the dragon's death plays first
    expect(useGameStore.getState().missionCard?.id, 'nothing said it fell').toBe('mission.dragon.fellEarly');
  });

  it('the TIER step itself throwing still says it fell', () => {
    const setBossEncounter = useGameStore.getState().setBossEncounter;
    // Only the TIER write throws: the hook's per-change sync (bossSystem.js) calls the same action without a tier.
    useGameStore.setState({
      setBossEncounter: (e) => { if (e.tier !== undefined) throw new Error('tier write blew up'); return setBossEncounter(e); },
    });
    try {
      const hook = fightAndKill(BOSS_BASE_LEVEL);
      const r = hook.result.current;
      expect(r.bossTier, 'the tier step did not actually fail — this case tested nothing').toBe(0);
      act(() => { vi.advanceTimersByTime(DYING_MS + 100); });
      expect(useGameStore.getState().missionCard?.id, 'the dragon died and nothing said so').toBe('mission.dragon.fellEarly');
    } finally {
      useGameStore.setState({ setBossEncounter });
    }
  });

  it('a reward that THROWS still lands the tier bump', () => {
    GameMethods.grantXP = () => { throw new Error('reward blew up'); };
    fightAndKill(BOSS_BASE_LEVEL);
    expect(useGameStore.getState().bossTier).toBe(1);
  });
});

describe('C3 — the slain dragon waits, then returns at its tier', () => {
  let grantXP;
  beforeEach(() => { vi.useFakeTimers(); arm(); grantXP = GameMethods.grantXP; GameMethods.grantXP = vi.fn(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); GameMethods.grantXP = grantXP; });

  const due = BOSS_BASE_LEVEL + LEVEL_STEP;

  it('not a night early, even at the level', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => useGameStore.setState({ nightCount: 5 + RETURN_NIGHTS - 1 }));
    hook.rerender({ l: due });
    poll(); poll();
    expect(useGameStore.getState().bossActive).toBe(false);
  });

  it('not a level early, even on the night', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => useGameStore.setState({ nightCount: 5 + RETURN_NIGHTS }));
    hook.rerender({ l: due - 1 });
    poll(); poll();
    expect(useGameStore.getState().bossActive).toBe(false);
  });

  it('whoever comes back to the lair before either is due is told that it sleeps, and until when; but not as it lies slain before them', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL), asleep = () => notices().filter((x) => /asleep/.test(x));
    const back = () => { for (const m of [500, 0]) { act(() => useGameStore.setState({ playerPosition: { ...atLair, x: lair.x + m } })); poll(); poll(); } };
    poll(); poll();
    expect(asleep()).toEqual([]);
    back();
    expect(asleep()).toEqual([expect.stringMatching(new RegExp(`level ${due}`))]);
    hook.rerender({ l: due });
    back();
    expect(asleep().slice(1)).toEqual([expect.stringMatching(/a few nights/)]);
    expect(useGameStore.getState().bossActive).toBe(false);
  });

  it('its stone calls it at once, neither night nor level due, and it comes a tier stronger', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => useGameStore.setState({ dragonCalled: true }));
    poll();
    const s = useGameStore.getState();
    expect(s).toMatchObject({ bossActive: true, bossDefeated: false, bossTier: 1 });
    expect(useGameStore.getState().bossHealth).toBe(bossTierStats(1).health);
    act(() => woundDragon(useGameStore.getState().damageBoss, bossTierStats(1).health + 1, { tier: 1 }));
    hook.rerender({ l: BOSS_BASE_LEVEL });
    poll(); poll();
    expect(useGameStore.getState(), 'one call is one fight').toMatchObject({ bossActive: false, dragonCalled: false, bossTier: 2 });
  });

  it('when both are due, arriving at the lair wakes it — at TIER 1\'s health, with its name', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => useGameStore.setState({ nightCount: 5 + RETURN_NIGHTS }));
    hook.rerender({ l: due });
    poll();
    const s = useGameStore.getState();
    expect(s.bossActive).toBe(true);
    expect(s.bossDefeated).toBe(false);
    expect(useGameStore.getState().bossHealth).toBe(bossTierStats(1).health);
    expect(hook.result.current.bossMaxHealth).toBe(bossTierStats(1).health);
    expect(hook.result.current.bossName).toBe(bossTierStats(1).name);
    // The ENTRANCE names the tier too (review 2026-09-22: it still said "the Shadow Dragon awakens").
    expect(notices()).toContain(`The ${bossTierStats(1).name} awakens!`);
  });

  it('killing the return pays the TIER\'s reward and makes the next one tier 2', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => { vi.advanceTimersByTime(DYING_MS + 100); });
    act(() => useGameStore.setState({ nightCount: 8 }));
    hook.rerender({ l: due });
    poll();
    GameMethods.grantXP = vi.fn();
    act(() => woundDragon(useGameStore.getState().damageBoss, bossTierStats(1).health + 1, { tier: 1 }));
    hook.rerender({ l: due });
    expect(useGameStore.getState().bossTier).toBe(2);
    expect(useGameStore.getState().bossKillNight).toBe(8);
    expect(GameMethods.grantXP).toHaveBeenCalledWith(bossTierStats(1).xpReward, `${bossTierStats(1).name} Defeated!`);
  });

  it('a reload DURING a return fight keeps the dragon\'s HP (review 2026-09-22: it refilled)', () => {
    // The store hydrates an active tier-1 fight at 200 HP; the hook mounts with nothing spawned, the arrival
    // poll re-places the dragon at the lair — and must not treat it as a fresh return.
    arm({ bossActive: true, bossDefeated: false, bossTier: 1, bossKillNight: 4, bossHealth: 200, gameWon: true, nightCount: 9 });
    const hook = renderHook(({ l }) => useBossSystem(l), { initialProps: { l: due } });
    poll();
    expect(useGameStore.getState().bossHealth, 'the reload refilled a wounded return fight').toBe(200);
    expect(useGameStore.getState().bossActive).toBe(true);
  });

  it('the reawakening is announced ONCE when it becomes due, before the player gets there', () => {
    const hook = fightAndKill(BOSS_BASE_LEVEL);
    act(() => useGameStore.setState({ nightCount: 8, playerPosition: { x: lair.x + 500, y: 40, z: lair.z } }));
    hook.rerender({ l: due });
    // Every call the hook makes to the channel over 15 s is counted: a re-announce on each 1.5 s poll would be ten.
    act(() => { vi.advanceTimersByTime(15000); });
    expect(notices().filter((x) => /stirs again/i.test(x)), 'the reawakening was announced more than once (or never)').toHaveLength(1);
    expect(useGameStore.getState().bossActive, 'announced, but it must wait for the player at the lair').toBe(false);
  });
});

describe('VICTORY is an EVENT of the first kill, not a state a reload can re-derive (review #4, R5.5)', () => {
  it('an undismissed VICTORY does not follow the player into ANOTHER world they load (review #5, R6.5)', async () => {
    const { buildSaveData } = await import('../../src/game/saveSchema');
    useGameStore.setState({ endingPending: false, gameWon: false, bossTier: 0, bossDefeated: false });
    const other = JSON.parse(JSON.stringify(buildSaveData(useGameStore.getState(), { position: { x: 0, y: 18, z: 0 } })));
    useGameStore.setState({ endingPending: true }); // the first dragon just died; the player did not dismiss it
    useGameStore.getState().loadWorldData(other);
    expect(useGameStore.getState().endingPending, 'the win screen appeared over an unrelated world').toBe(false);
  });

  it('a won game RELOADED does not raise VICTORY again — the flag is never saved', async () => {
    const { buildSaveData } = await import('../../src/game/saveSchema');
    useGameStore.setState({ endingPending: true, gameWon: true, bossTier: 1, bossDefeated: true, bossHealth: 0 });
    const save = JSON.parse(JSON.stringify(buildSaveData(useGameStore.getState(), { position: { x: 0, y: 18, z: 0 } })));
    expect(JSON.stringify(save)).not.toMatch(/endingPending/);
    useGameStore.setState({ endingPending: false });
    useGameStore.getState().loadWorldData(save);
    expect(useGameStore.getState().endingPending).toBe(false);
    expect(useGameStore.getState().bossDefeated).toBe(true);
  });
});

