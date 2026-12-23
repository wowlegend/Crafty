import { describe, it, expect, afterEach, vi } from 'vitest';
import { worldDelta, realDelta, tickWorldClock, isWorldFrozen, worldNow } from '../../src/game/worldClock.ts';
import { useGameStore } from '../../src/store/useGameStore';

/**
 * THE FREEZE REACHES EVERY WORLD CONSUMER (QUEUE R2.6; plan 2026-09-22-crafty-sota-baseline-tranche Task 5).
 *
 * Hitstop froze the mobs, the AI clock and the boss because each was edited to read worldTimeScale — and
 * allies, projectiles, particles, zones, orbs and loot kept moving through it. Opt-in per consumer is the
 * defect shape: the next world system written would not opt in either. So this is a CENSUS over every
 * useFrame in src/: a callback that takes the frame delta must route it through worldDelta (it freezes) or
 * realDelta (it runs on real time, and says so at its own call site). A raw use anywhere in the body is red.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED:
 *   D1 a world site reads its raw delta again (LootSystem)   D2 plausible-wrong: worldDelta inverted (frozen = moving)
 *   D3 plausible-wrong: worldDelta ignores the freeze        D4 the census's arrow-head pattern misses a site
 *   D5 plausible-wrong: an ally system routed through realDelta   D6 a routed site reads the raw delta once more
 *   (review #3:) T1 the ticker unmounted from GameScene   T2 plausible-wrong: worldDelta recomputes per call again
 *   R2 plausible-wrong: the physics debris back on worldDelta (its lifetime frozen while Rapier keeps it falling)
 *   N3 the hub-NPC routine reads its raw delta (it walked through every freeze at a per-FRAME pace)
 *   (R2.7:) C1 plausible-wrong: the whole tick counted as frozen (not the overlap)   C2 the freeze ignored
 *   C3 the worker sent the wall clock again   C4 MobModel's telegraph reads the wall clock again
 *   C5 the dragon's timers on the wall clock again (R5.4)
 *   (review #5:) C6 the store stops banking finished bursts (a between-frames burst is lost again — R6.6)
 *   C7 plausible-wrong: the clock ignores the banked total
 *
 * BLIND SPOT: the census proves each site DECIDED, not that it decided right — a world system routed through
 * realDelta passes. The world/real split is listed in the plan task and is the review surface. Callbacks passed
 * by reference (useFrame(tick)) and consumers animated by ABSOLUTE time (state.clock, performance.now()) are
 * not delta readers and are invisible here; the latter still move through a freeze (R2.7).
 */

describe('worldDelta — through the real store', () => {
  afterEach(() => useGameStore.setState({ hitstopUntil: 0 }));

  afterEach(() => tickWorldClock());

  it('is 0 inside a freeze and the frame\'s delta outside it, as of the frame\'s tick', () => {
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0);
    expect(isWorldFrozen()).toBe(true);
    useGameStore.setState({ hitstopUntil: performance.now() - 1 });
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0.016);
    expect(isWorldFrozen()).toBe(false);
    useGameStore.setState({ hitstopUntil: 0 });
    tickWorldClock();
    expect(worldDelta(0.033)).toBe(0.033);
  });

  it('ONE answer per frame: a freeze that begins mid-frame waits for the next tick (review #3, R4.10)', () => {
    tickWorldClock();
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    expect(worldDelta(0.016), 'a consumer later in the same frame saw a different world than an earlier one').toBe(0.016);
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0);
  });

  it('realDelta is the delta, freeze or not — the name is the decision', () => {
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    expect(realDelta(0.016)).toBe(0.016);
  });
});

describe('worldNow — the WORLD clock does not advance through a freeze (QUEUE R2.7)', () => {
  // Far past any time an earlier test ticked with, so this block's ticks are the only ones that count.
  const T = 1e9;
  const freeze = (start, until) => useGameStore.setState({ hitstopStart: T + start, hitstopUntil: T + until });
  afterEach(() => useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0 }));

  it('unfrozen, it keeps wall time; a 200 ms freeze leaves it exactly 200 ms behind, however the ticks fall', () => {
    freeze(0, 0);
    tickWorldClock(T + 0);
    const w0 = worldNow();
    tickWorldClock(T + 100);
    expect(worldNow() - w0, 'the world clock did not keep wall time while unfrozen').toBeCloseTo(100, 9);
    freeze(150, 350); // begins BETWEEN two ticks and ends between two others
    tickWorldClock(T + 200);
    tickWorldClock(T + 300);
    tickWorldClock(T + 400);
    tickWorldClock(T + 500);
    expect(worldNow() - w0, 'the frozen span was not subtracted exactly (only whole ticks, or none)').toBeCloseTo(300, 9);
  });

  it('a burst that EXTENDS mid-freeze subtracts its whole span', () => {
    freeze(1000, 1100);
    tickWorldClock(T + 1000);
    const w0 = worldNow();
    tickWorldClock(T + 1050);
    freeze(1000, 1180); // a second hit stacks the burst (hitstopStart is the burst's start)
    tickWorldClock(T + 1200);
    expect(worldNow() - w0).toBeCloseTo(20, 9);
  });

  it('a burst that ENDS and another that STARTS between two frames: both are subtracted (review #5, R6.6)', () => {
    // Through the REAL writer, triggerHitstop, with the wall clock pinned: A freezes 90..100, a frame at 95, B
    // freezes 105..125, the next frame at 111. Frozen so far: 10 (all of A) + 6 (B) = 16, so the world reads 95.
    // Summing per-tick overlaps with only the burst in force lost A's tail (5 ms) and read 100.
    const spy = vi.spyOn(performance, 'now');
    try {
      useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0, hitstopFrozenTotal: 0 });
      spy.mockReturnValue(T + 90); useGameStore.getState().triggerHitstop(10);
      tickWorldClock(T + 95);
      expect(worldNow()).toBeCloseTo(T + 90, 9);
      spy.mockReturnValue(T + 105); useGameStore.getState().triggerHitstop(20);
      tickWorldClock(T + 111);
      expect(worldNow(), 'the first burst\'s tail was lost between frames').toBeCloseTo(T + 95, 9);
    } finally {
      spy.mockRestore();
      useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0, hitstopFrozenTotal: 0 });
    }
  });

});
