// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossHide } from '../../src/game/bossCombat.js';
import { renderHook, cleanup, act } from '@testing-library/react';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { blightHeartSite } from '../../src/world/blightHeart';
import { woundDragon } from '../_support/woundDragon.js';
import { bossTierStats, BOSS_BASE_LEVEL } from '../../src/game/bossTier.js';
import { HITSTOP } from '../../src/game/trauma.js';
import { SLOWMO } from '../../src/game/slowMo.js';
import { DRAGON_CLIP_S } from '../../src/dragon/pose.ts';
import { tickWorldClock, worldNow, worldDelta } from '../../src/game/worldClock.js';
import { dragonMounted } from '../../src/dragon/loader.ts';
import { bossCombat } from '../../src/game/bossCombat.js';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

/**
 * THE SLOW-MOTION KILLING BLOW (Shadow Dragon plan, Unit 6), through the real world clock, the real store and the real
 * boss hook: the kill holds the world for the boss hitstop, then runs it at 0.15x rising to 1x over 600 ms; the world
 * clock never runs backwards across it and loses exactly the freeze plus the ramp; no hitstop cuts the ramp short; the
 * slain dragon stays mounted, dying, through it; and a second kill within 10 s, or the juice dial at 0, takes none.
 *
 * BLIND SPOT: the collapse pose itself (dragon/Dragon.tsx, game/slowMo.js dragonFalls) is drawn only in a browser;
 * its numbers are slowMo.test.js's.
 */
const lair = blightHeartSite();
const atLair = { x: lair.x, y: 40, z: lair.z };
const poll = () => act(() => { vi.advanceTimersByTime(1600); });

const arm = (over = {}) => useGameStore.setState({
  addNotification: vi.fn(),
  playerPosition: atLair, gameWon: false, hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0,
  slowMoStart: 0, slowMoLostTotal: 0, dragonDying: false, juiceIntensity: 1, gameStarted: false,
  bossHealth: bossTierStats(0).health, bossActive: false, bossDefeated: false, bossTier: 0, bossKillNight: 0,
  nightCount: 5, getMobGroundLevel: null, endingPending: false, missionCard: null, ...over,
});

const fightAndKill = (lvl = BOSS_BASE_LEVEL) => {
  const hook = renderHook(({ l }) => useBossSystem(l), { initialProps: { l: lvl } });
  poll();
  expect(useGameStore.getState().bossActive, 'the dragon never spawned').toBe(true);
  tickWorldClock(performance.now());
  act(() => woundDragon(useGameStore.getState().damageBoss, bossTierStats(0).health + 1));
  hook.rerender({ l: lvl });
  return hook;
};

describe('the world clock through a kill', () => {
  beforeEach(() => arm());

  it('never runs backwards, and loses exactly the freeze and the ramp', () => {
    useGameStore.setState({ hitstopStart: 1000, hitstopUntil: 1000 + HITSTOP.boss, slowMoStart: 1000 + HITSTOP.boss });
    let prev = -Infinity;
    for (let now = 900; now <= 3000; now += 5) {
      tickWorldClock(now);
      expect(worldNow(), `the clock ran backwards at ${now}`).toBeGreaterThanOrEqual(prev);
      prev = worldNow();
    }
    expect(worldNow()).toBeCloseTo(3000 - HITSTOP.boss - 255, 6);
  });

  it('runs at 0.15x as the ramp starts, and at full speed once it ends', () => {
    useGameStore.setState({ slowMoStart: 5000 });
    tickWorldClock(5000);
    expect(worldDelta(0.01)).toBeCloseTo(0.01 * SLOWMO.floor, 6);
    tickWorldClock(5000 + SLOWMO.ms);
    expect(worldDelta(0.01)).toBeCloseTo(0.01, 6);
  });

  it('a second ramp banks the first, so the clock stays exact', () => {
    useGameStore.setState({ slowMoStart: 1000 });
    useGameStore.getState().triggerSlowMo(20000);
    tickWorldClock(30000);
    expect(worldNow()).toBeCloseTo(30000 - 255 - 255, 6);
  });
});

describe('no hitstop cuts the ramp short', () => {
  beforeEach(() => arm());

  it('a hit scheduled into a ramp is not taken; after it ends, it is', () => {
    useGameStore.setState({ slowMoStart: performance.now() + 50 });
    useGameStore.getState().triggerHitstop(90);
    expect(useGameStore.getState().hitstopUntil).toBe(0);
    useGameStore.setState({ slowMoStart: performance.now() - SLOWMO.ms - 1 });
    useGameStore.getState().triggerHitstop(90);
    expect(useGameStore.getState().hitstopUntil).toBeGreaterThan(0);
  });
});

describe('the kill', () => {
  let grantXP;
  beforeEach(() => { vi.useFakeTimers(); arm(); grantXP = GameMethods.grantXP; GameMethods.grantXP = vi.fn(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); GameMethods.grantXP = grantXP; });

  it('ends the fight, keeps the dragon mounted, dying, and starts the ramp where the freeze ends', () => {
    fightAndKill();
    const s = useGameStore.getState();
    expect(s.bossActive).toBe(false);
    expect(s.dragonDying, 'the slain dragon is not kept dying').toBe(true);
    expect(dragonMounted(s), 'the slain dragon is unmounted at the kill').toBe(true);
    expect(s.hitstopUntil, 'the kill did not hold the world').toBeGreaterThan(0);
    expect(s.slowMoStart, 'the kill took no slow motion').toBeGreaterThan(0);
    expect(s.slowMoStart).toBeGreaterThanOrEqual(s.hitstopUntil);
    // It dies where it is seen: its whole death clip on the world's clock, with nothing written over it till then.
    let died = 0;
    let gone = false;
    let last = null;
    for (let ms = 0; ms < 8000 && !gone; ms += 20) { // its sparks outlive it, under the word of its fall
      act(() => { vi.advanceTimersByTime(20); });
      tickWorldClock(performance.now());
      if (last !== null) died += worldNow() - last;
      last = worldNow();
      gone = !useGameStore.getState().dragonDying;
      if (died <= DRAGON_CLIP_S.death * 1000) expect(useGameStore.getState().missionCard, `its fall was told ${ms} ms into its death`).toBeNull();
    }
    expect(died, 'the slain dragon was taken away before its death had played').toBeGreaterThan(DRAGON_CLIP_S.death * 1000);
    expect(gone, 'the slain dragon was never taken away').toBe(true);
    expect(useGameStore.getState().missionCard?.id, 'the first kill was never told').toBe('mission.dragon.fellEarly');
    expect(dragonMounted(useGameStore.getState())).toBe(false);
  });

  it('a menu opened over its death holds the rest of it, and the word of it', () => {
    fightAndKill();
    act(() => { vi.advanceTimersByTime(10000); }); // the world's clock stands still
    expect(useGameStore.getState()).toMatchObject({ dragonDying: true, missionCard: null });
    tickWorldClock(performance.now());
    act(() => { vi.advanceTimersByTime(100); });
    expect(useGameStore.getState()).toMatchObject({ dragonDying: false, missionCard: { id: 'mission.dragon.fellEarly' } });
  });

  it('a hit that costs the dragon health stamps its flinch clock on the shared record', () => {
    const hook = renderHook(({ l }) => useBossSystem(l), { initialProps: { l: BOSS_BASE_LEVEL } });
    poll();
    bossCombat.hitAt = bossCombat.took = 0;
    act(() => useGameStore.getState().damageBoss(10 * BOSS_HIDE));
    expect(bossCombat.hitAt, 'a hit left no flinch clock').toBeGreaterThan(0);
    hook.unmount();
  });

  it('takes no ramp with the juice dial at 0', () => {
    arm({ juiceIntensity: 0 });
    fightAndKill();
    expect(useGameStore.getState().slowMoStart).toBe(0);
  });

  it('takes no second ramp within 10 s of the last', () => {
    // Under fake timers the page clock starts at 0, so the last ramp is placed just ahead of the kill's poll.
    const recent = performance.now() + 500;
    arm({ slowMoStart: recent });
    fightAndKill();
    expect(useGameStore.getState().slowMoStart).toBe(recent);
  });
});
