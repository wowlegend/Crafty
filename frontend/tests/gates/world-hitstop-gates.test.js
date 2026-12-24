import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { worldTimeScale, stackHitstop, hitstopForHit, HITSTOP_BURST_CAP_MS } from '../../src/game/hitstop.js';
import { HITSTOP } from '../../src/game/trauma.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// A heavy hit freezes the world and not only the player: the store's triggerHitstop writes it, and everything that moves reads worldDelta.
describe('worldTimeScale', () => {
  it('is 0 inside the freeze and exactly 1 from the instant it ends', () => {
    expect(worldTimeScale(100, 150)).toBe(0);
    expect(worldTimeScale(150, 150)).toBe(1);
    expect(worldTimeScale(200, 0)).toBe(1);
    expect(worldTimeScale(200, undefined)).toBe(1);
  });
});

describe('stackHitstop — a burst extends the freeze, but never past the cap', () => {
  it('five quick 90 ms hits freeze for the cap, not for 250 ms', () => {
    let s = { until: 0, start: 0 };
    const untils = [];
    for (const now of [0, 40, 80, 120, 160]) { s = stackHitstop(s, now, 90); untils.push(s.until); }
    expect(untils).toEqual([90, 130, 170, 180, 180]);
    expect(s.until - s.start).toBe(HITSTOP_BURST_CAP_MS);
  });

  it('a hit after the freeze ended starts a NEW burst at that instant', () => {
    const s = stackHitstop({ until: 180, start: 0 }, 500, 90);
    expect(s).toEqual({ until: 590, start: 500 });
  });

  it('ONE deliberate long freeze is honoured, and a later hit never SHORTENS a freeze', () => {
    // The dragon's arrival holds 220 ms on purpose. The cap bounds blows that stack, not one long beat, and a light hit inside it does not cut
    // it short.
    const s = stackHitstop({ until: 0, start: 0 }, 1000, 220);
    expect(s).toEqual({ until: 1220, start: 1000 });
    expect(stackHitstop(s, 1100, 45)).toEqual({ until: 1220, start: 1000 });
  });

  it('a zero or negative hit changes nothing', () => {
    expect(stackHitstop({ until: 90, start: 0 }, 10, 0)).toEqual({ until: 90, start: 0 });
  });
});

describe('the store is the ONE writer, and it caps', () => {
  beforeEach(() => useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0 }));
  afterEach(() => vi.restoreAllMocks());

  it('triggerHitstop stacks and caps like the pure rule, on the clock it reads', () => {
    // The clock is pinned: two hits in the same instant can never exceed the cap.
    const clock = vi.spyOn(performance, 'now');
    clock.mockReturnValue(1000);
    useGameStore.getState().triggerHitstop(160);
    clock.mockReturnValue(1100);
    useGameStore.getState().triggerHitstop(160); // uncapped this would end at 1260
    expect(useGameStore.getState()).toMatchObject({ hitstopStart: 1000, hitstopUntil: 1000 + HITSTOP_BURST_CAP_MS });
  });

});

describe('every hit the player lands has weight — the boss too', () => {
  it('hitstopForHit tiers by the damage dealt and scales by the juice dial', () => {
    expect(hitstopForHit(45)).toBe(HITSTOP.crit);
    expect(hitstopForHit(40)).toBe(HITSTOP.crit);
    expect(hitstopForHit(35)).toBe(HITSTOP.heavy);
    expect(hitstopForHit(29)).toBe(HITSTOP.light);
    expect(hitstopForHit(45, 0.5)).toBe(HITSTOP.crit * 0.5);
    expect(hitstopForHit(45, 0)).toBe(0);
  });

});

