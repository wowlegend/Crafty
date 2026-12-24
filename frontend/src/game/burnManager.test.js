// What burns on: a tick a second of the world's time, whatever holds the world or the frames.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeBurnManager } from './burnManager.js';
import { useGameStore } from '../store/useGameStore';
import { setActive } from '../input/inputState';
import { tickWorldClock } from './worldClock.js';

beforeEach(() => {
  vi.useFakeTimers();
  useGameStore.setState({ gameStarted: true, isAlive: true, hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0 });
  setActive(true);
  tickWorldClock(performance.now());
});
afterEach(() => {
  setActive(false);
  useGameStore.setState({ gameStarted: false, hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0 });
  vi.useRealTimers();
});

const FRAME_MS = 16;
function frame(mgr, ms = FRAME_MS) {
  vi.advanceTimersByTime(ms);
  tickWorldClock(performance.now());
  mgr.pump();
}
function frames(mgr, ms, step = FRAME_MS) {
  for (let t = 0; t < ms; t += step) frame(mgr, step);
}

describe('makeBurnManager: fire damage over time, a tick per second of world time', () => {
  it('ticks damage once per second for `duration` ticks, then clears', () => {
    const hits = [];
    const mgr = makeBurnManager();
    const t0 = performance.now();
    mgr.start('m1', 3, 5, () => (id, dps) => { hits.push([id, dps, performance.now() - t0]); return { id, health: 10 }; });
    frames(mgr, 4000); // well past the 3 s burn
    expect(hits.map(([id, dps]) => [id, dps])).toEqual([['m1', 5], ['m1', 5], ['m1', 5]]); // exactly 3 ticks
    expect(hits.map(([, , t]) => Math.round(t / 1000)), 'the ticks did not come a second apart').toEqual([1, 2, 3]);
  });

  it('stops the instant the mob is gone (damageMob returns null)', () => {
    const mgr = makeBurnManager();
    let calls = 0;
    mgr.start('m1', 10, 5, () => () => { calls++; return calls < 2 ? { id: 'm1' } : null; });
    frames(mgr, 10000);
    expect(calls).toBe(2); // tick 1 hits, tick 2 sees the mob dead and clears
  });

  // The unmount cleanup: a burn still active when BurnSystem unmounts must deal nothing more.
  // MUTATION-PROOF: make stopAll a no-op and damage keeps landing after it.
  it('stopAll() halts an in-flight burn so no further damage lands (the unmount cleanup)', () => {
    const hits = [];
    const mgr = makeBurnManager();
    mgr.start('m1', 100, 5, () => (id) => { hits.push(id); return { id }; }); // a long burn, still active
    frames(mgr, 2000);
    const before = hits.length;
    expect(before).toBe(2);
    mgr.stopAll(); // <- component unmount
    frames(mgr, 10000);
    expect(hits.length).toBe(before); // no further ticks after stopAll
  });

  describe('a held world holds the burn: no damage lands and no tick is spent', () => {
    it('through a pause, keeping the part of the second it had run, then every remaining tick lands after the resume', () => {
      const hits = [];
      const mgr = makeBurnManager();
      mgr.start('m1', 3, 5, () => (id) => { hits.push(performance.now()); return { id }; });
      frames(mgr, 1504);
      expect(hits.length, 'the burn never ticked in play').toBe(1);
      setActive(false);
      frames(mgr, 5008);
      expect(hits.length, 'the burn ticked while the game was paused').toBe(1);
      setActive(true);
      const resumed = performance.now();
      frames(mgr, 4000);
      expect(hits.length, 'the burn lost ticks to the pause').toBe(3);
      // Half a second of world time had run toward the second tick when the pause began, so it lands half a second after
      // the resume, not a whole second.
      expect(hits[1] - resumed, `the second tick came ${hits[1] - resumed} ms after the resume`).toBeGreaterThanOrEqual(496 - FRAME_MS);
      expect(hits[1] - resumed, `the second tick came ${hits[1] - resumed} ms after the resume`).toBeLessThanOrEqual(496 + FRAME_MS);
    });

    it('through a hitstop, then every tick lands after it', () => {
      const hits = [];
      const mgr = makeBurnManager();
      useGameStore.getState().triggerHitstop(3000);
      mgr.start('m1', 2, 5, () => (id) => { hits.push(id); return { id }; });
      frames(mgr, 2992);
      expect(hits.length, 'the burn ticked through a hitstop').toBe(0);
      frames(mgr, 3008);
      expect(hits.length, 'the burn lost ticks to the hitstop').toBe(2);
    });
  });

  describe('through repeated hitstops, each tick lands on its second of world time', () => {
    function underFreezes(everyMs, freezeMs, wallMs) {
      const hits = [];
      const freezes = [];
      const mgr = makeBurnManager();
      const t0 = performance.now();
      const worldAt = (t) => (t - t0) - freezes.reduce((s, [a, b]) => s + Math.max(0, Math.min(t, b) - a), 0);
      mgr.start('m1', 4, 5, () => (id) => { hits.push(worldAt(performance.now())); return { id }; });
      for (let t = 0; t < wallMs; t += FRAME_MS) {
        frame(mgr);
        const now = performance.now();
        if (Math.floor((now - t0) / everyMs) > Math.floor((now - t0 - FRAME_MS) / everyMs)) {
          useGameStore.getState().triggerHitstop(freezeMs);
          freezes.push([now, now + freezeMs]);
        }
      }
      return { hits, world: worldAt(performance.now()), freezes: freezes.length };
    }
    const onTheSecond = (r) => r.hits.map((w, i) => w >= (i + 1) * 1000 && w < (i + 1) * 1000 + FRAME_MS);

    it('a 45 ms freeze every 700 ms for 4.8 s, at 16 ms frames: four ticks, each within a frame of its second', () => {
      const r = underFreezes(700, 45, 4800);
      expect(r.freezes, `SETUP: the case froze the world ${r.freezes} times`).toBe(6);
      expect(r.world, `SETUP: ${r.world} ms of world time ran`).toBeGreaterThan(4000);
      expect(r.hits.length, `the burn dealt ${r.hits.length} of its 4 ticks in ${Math.round(r.world)} ms of world time: ${JSON.stringify(r.hits)}`).toBe(4);
      expect(onTheSecond(r), `the ticks, in ms of world time: ${JSON.stringify(r.hits)}`).toEqual([true, true, true, true]);
    });
  });

  describe('at slow frame rates, each tick lands on the first frame past its second', () => {
    it('ticks on time from the frame loop', () => {
      const hits = [];
      const mgr = makeBurnManager();
      mgr.start('m1', 3, 5, () => (id) => { hits.push([id, Math.round(performance.now())]); return { id }; });
      const t0 = performance.now();
      for (let i = 0; i < 32; i++) frame(mgr, 100);
      expect(hits.length, `3.2 s into a 3-tick burn, the frame loop dealt ${hits.length} ticks: ${JSON.stringify(hits.map(([, t]) => t - t0))}`).toBe(3);
      expect(hits.map(([, t]) => Math.round((t - t0) / 1000)), 'the ticks did not come a second apart').toEqual([1, 2, 3]);
    });
  });

  // A stalled frame (CI's slowest, or a tab brought back) passes seconds of world time at once: the burn deals the ticks
  // it owes, one a frame, so it ends on its own seconds of world time and never lands them all in one frame.
  it('after a 3.5 s stalled frame, the three ticks it owes land a frame apart', () => {
    const hits = [];
    const mgr = makeBurnManager();
    const t0 = performance.now();
    mgr.start('m1', 4, 5, () => (id) => { hits.push(Math.round(performance.now() - t0)); return { id }; });
    frame(mgr, 3500);
    frames(mgr, 1000);
    expect(hits, 'the ticks, ms after the burn began').toEqual([3500, 3516, 3532, 4012]); // the fourth: the first frame past 4 s
  });
});
