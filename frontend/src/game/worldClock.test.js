import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tickWorldClock, worldDelta, isWorldFrozen, isWorldFrozenNow, worldNow } from './worldClock.js';
import { useGameStore } from '../store/useGameStore';
import { setActive } from '../input/inputState';

// Each test ticks on its own stretch of the clock, far past the last one: the clock's pause total is module state, and
// a tick earlier than the previous one would read as time running backwards across a pause.
let T = 1e9;
const at = (ms) => T + ms;

const playing = () => { useGameStore.setState({ gameStarted: true, isAlive: true }); setActive(true); };
const noHitstop = () => useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0 });

beforeEach(() => { T += 1e6; noHitstop(); playing(); tickWorldClock(at(0)); });
afterEach(() => { noHitstop(); playing(); tickWorldClock(at(900000)); useGameStore.setState({ gameStarted: false }); setActive(false); });

describe('the pause freezes the world through the one scale', () => {
  it('input going dead in play makes the frame scale 0, and live input makes it 1 again, as of the next tick', () => {
    expect(worldDelta(0.016)).toBe(0.016);
    setActive(false);
    expect(worldDelta(0.016), 'a pause that begins mid-frame waits for the next tick, like a hitstop').toBe(0.016);
    tickWorldClock(at(16));
    expect(worldDelta(0.016)).toBe(0);
    expect(isWorldFrozen()).toBe(true);
    setActive(true);
    tickWorldClock(at(32));
    expect(worldDelta(0.016)).toBe(0.016);
    expect(isWorldFrozen()).toBe(false);
  });

  it('does not freeze the world behind the title or on the death screen', () => {
    setActive(false);
    useGameStore.setState({ gameStarted: false });
    tickWorldClock(at(16));
    expect(isWorldFrozen(), 'the title').toBe(false);
    useGameStore.setState({ gameStarted: true, isAlive: false });
    tickWorldClock(at(32));
    expect(isWorldFrozen(), 'the death screen').toBe(false);
    useGameStore.setState({ isAlive: true });
    tickWorldClock(at(48));
    expect(isWorldFrozen(), 'the same state, alive and in play, is a pause').toBe(true);
  });
});

describe('worldNow — the world clock does not advance through a pause', () => {
  it('holds from the tick the pause is seen to the tick it ends, then carries on without a jump', () => {
    const w0 = worldNow();
    tickWorldClock(at(100));
    expect(worldNow() - w0).toBeCloseTo(100, 9);
    setActive(false);
    tickWorldClock(at(200));
    const held = worldNow();
    expect(held - w0).toBeCloseTo(200, 9);
    tickWorldClock(at(300));
    tickWorldClock(at(5000));
    expect(worldNow(), 'the world clock ran while paused').toBe(held);
    setActive(true);
    tickWorldClock(at(5100));
    expect(worldNow(), 'the world clock jumped at the resume').toBe(held);
    tickWorldClock(at(5200));
    expect(worldNow() - held, 'the world clock did not run again after the resume').toBeCloseTo(100, 9);
  });

  it('a hitstop overlapping a pause is subtracted once, so the clock never runs backwards', () => {
    const w0 = worldNow();
    useGameStore.setState({ hitstopStart: at(150), hitstopUntil: at(350), hitstopFrozenTotal: 0 });
    tickWorldClock(at(100));
    setActive(false);
    const reads = [];
    for (const t of [200, 300, 400, 500]) { tickWorldClock(at(t)); reads.push(worldNow() - w0); }
    setActive(true);
    for (const t of [600, 700]) { tickWorldClock(at(t)); reads.push(worldNow() - w0); }
    // Ran 0..150, frozen by the hitstop 150..200, paused 200..600 (the hitstop's tail inside it counted once), ran on.
    expect(reads.map((r) => +r.toFixed(6))).toEqual([150, 150, 150, 150, 150, 250]);
  });

  it('a pause that begins and ends between two ticks is never seen, so it costs the world nothing', () => {
    const w0 = worldNow();
    setActive(false);
    setActive(true);
    tickWorldClock(at(100));
    expect(worldNow() - w0).toBeCloseTo(100, 9);
  });
});

describe('a blow\'s freeze', () => {
  const freeze = (start, until) => useGameStore.setState({ hitstopStart: at(start), hitstopUntil: at(until) });

  it('leaves the world clock behind by exactly its length, however the frames fall', () => {
    const w0 = worldNow();
    freeze(150, 350);
    for (const t of [200, 300, 400, 500]) tickWorldClock(at(t));
    expect(worldNow() - w0).toBeCloseTo(300, 9);
  });

  it('that a second blow lengthens counts whole', () => {
    const w0 = worldNow();
    freeze(1000, 1100);
    tickWorldClock(at(1050));
    expect(worldDelta(0.016)).toBe(0);
    freeze(1000, 1180);
    tickWorldClock(at(1200));
    expect(worldNow() - w0).toBeCloseTo(1020, 9);
    expect(worldDelta(0.016)).toBe(0.016);
  });

  it('that ends between two frames, with another begun before the second: both count', () => {
    const spy = vi.spyOn(performance, 'now');
    try {
      const w0 = worldNow();
      spy.mockReturnValue(at(90)); useGameStore.getState().triggerHitstop(10);
      tickWorldClock(at(95));
      spy.mockReturnValue(at(105)); useGameStore.getState().triggerHitstop(20);
      tickWorldClock(at(111));
      expect(worldNow() - w0).toBeCloseTo(95, 9);
    } finally { spy.mockRestore(); }
  });
});

describe('isWorldFrozenNow — the same rule, read at the call, for a timer tick', () => {
  it('sees a pause or a hitstop the moment it begins, without waiting for a frame', () => {
    const now = performance.now();
    expect(isWorldFrozenNow(now)).toBe(false);
    setActive(false);
    expect(isWorldFrozen(), 'the frame answer is stale until the next tick').toBe(false);
    expect(isWorldFrozenNow(now), 'the timer answer is not').toBe(true);
    setActive(true);
    useGameStore.setState({ hitstopUntil: now + 1000 });
    expect(isWorldFrozenNow(now), 'a hitstop holds a timer tick too').toBe(true);
    expect(isWorldFrozenNow(now + 1000), 'and lets go the instant it ends').toBe(false);
  });

  it('agrees with the frame answer over every pause input and a hitstop on or off', () => {
    let checked = 0;
    for (const gameStarted of [false, true]) for (const isAlive of [false, true]) for (const active of [false, true])
      for (const hit of [false, true]) {
        T += 1000;
        setActive(active);
        useGameStore.setState({ gameStarted, isAlive, hitstopStart: at(0), hitstopUntil: hit ? at(500) : 0 });
        tickWorldClock(at(100));
        expect(isWorldFrozenNow(at(100)), JSON.stringify({ gameStarted, isAlive, active, hit })).toBe(isWorldFrozen());
        checked += 1;
      }
    expect(checked).toBe(16);
  });
});
