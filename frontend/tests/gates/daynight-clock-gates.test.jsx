// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';

/**
 * The day/night clock's three contracts, DRIVEN rather than grepped.
 *
 * CONVERTED 2026-09-22, selected by `gate-census.mjs` which scored this file 0/5. Every assertion was a
 * bare `src.includes('isCaptureMode')` / `includes('getInput')` / `includes('setInterval')` — and the file
 * said so itself: "a bare mention in a comment is allowed so the contract can be documented". So all three
 * were satisfiable by the very comment block describing them. Delete the whole hook body, leave the
 * docblock, and the old gate stayed green.
 *
 * WHAT IS DRIVEN NOW, and why each form is the honest one:
 *
 *   GAME-LOOP ISOLATION is proved by ADVANCING TIMERS and observing a tick. That is stronger than any
 *   grep for `setInterval`, because a useFrame implementation cannot respond to `vi.advanceTimersByTime`
 *   at all — the property is demonstrated by the mechanism rather than asserted about the text.
 *
 *   THE PAUSE GATES are proved by flipping each input and observing that the tick stops. The pure
 *   decision (`shouldAdvanceClock`) is exhaustively unit-tested elsewhere; what was never executed is that
 *   the HOOK reads those gates LIVE each tick rather than capturing them at mount — the producer/consumer
 *   split again, with the producer untested.
 *
 *   CLEANUP is proved by unmounting and advancing time: a leaked interval keeps ticking forever, which on
 *   a hook that writes to the store every second is a real leak and invisible to a source scan.
 *
 * Mutation-Proof: in commit trailers, not here (DECISIONS 2026-10-28 15c).
 *
 * BLIND SPOT, stated (R7): this drives the hook in isolation with the store, input and capture flag
 * mocked. It does not prove the hook is MOUNTED by the app — that is one call site, and `runtime-reach`
 * is the instrument that would notice it going unreached.
 */
const setGameTime = vi.fn();
let active = true;
let capture = false;
let world = {}; // the rest of the store the world clock reads: a hitstop's span

vi.mock('../../src/store/useGameStore', () => ({
  useGameStore: { getState: () => ({ setGameTime, ...world }) },
}));
vi.mock('../../src/input/inputState', () => ({ getInput: () => ({ active }) }));
vi.mock('../../src/devtest/captureMode', () => ({ isCaptureMode: () => capture }));

const { useDayNightClock } = await import('../../src/game/useDayNightClock.ts');
const dayNight = await import('../../src/game/dayNight.js');

const Host = ({ isWorldBuilt = true, isAlive = true }) => {
  useDayNightClock({ isWorldBuilt, isAlive });
  return null;
};

beforeEach(() => { vi.useFakeTimers(); setGameTime.mockClear(); active = true; capture = false; world = {}; });
afterEach(() => { vi.useRealTimers(); });

describe('day/night clock — pause, determinism and loop isolation, driven', () => {
  it('advances on a TIMER — which is what Game-Loop-Isolation means here', () => {
    // A useFrame implementation cannot respond to advanceTimersByTime at all, so a tick here IS the proof.
    const { unmount } = render(<Host />);
    expect(setGameTime).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('steps the base rate, and 60 units a tick during a dawn rush, landing on the dawn (W3-A N6a)', () => {
    const { unmount } = render(<Host />);
    world = { gameTime: 900, isDay: false, dawnRush: null };
    vi.advanceTimersByTime(1000);
    expect(setGameTime.mock.calls[0][0](900)).toBe(900 + dayNight.GAME_UNITS_PER_SECOND);
    world = { gameTime: 1160, isDay: false, dawnRush: { night: 1, startedAt: 980 } };
    vi.advanceTimersByTime(1000);
    expect(setGameTime.mock.calls[1][0](1160), 'the rush tick overshot the dawn or was not taken').toBe(1200);
    unmount();
  });

  it('ticks once per second, not faster', () => {
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(3000);
    expect(setGameTime).toHaveBeenCalledTimes(3); // cadence, not merely "it ticked"
    unmount();
  });

  it('PAUSES in capture mode — the determinism contract the visual oracle depends on', () => {
    const live = render(<Host />);
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(1); // presence first: the harness can see a tick
    live.unmount();

    setGameTime.mockClear();
    capture = true;
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(5000);
    expect(setGameTime).not.toHaveBeenCalled();
    unmount();
  });

  it('PAUSES when input is not active — time stops in menus and at click-to-play', () => {
    active = false;
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(5000);
    expect(setGameTime).not.toHaveBeenCalled();
    unmount();
  });

  it('reads the gates LIVE each tick, not once at mount', () => {
    // The defect a grep for `getInput` cannot see: the token stays present either way. Flip the gate
    // AFTER mount and the next tick must respect it.
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(1);
    active = false;
    vi.advanceTimersByTime(5000);
    expect(setGameTime).toHaveBeenCalledTimes(1); // no further ticks
    active = true;
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(2); // and it resumes
    unmount();
  });

  it('holds while the world is held by a hitstop, read live, and runs again the moment it ends', () => {
    // A tick that lands inside a freeze is skipped, so over many hits the clock loses, on average, the time the world
    // spent frozen: the same time worldNow loses.
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(1);
    world = { hitstopStart: 0, hitstopUntil: Number.MAX_SAFE_INTEGER };
    vi.advanceTimersByTime(3000);
    expect(setGameTime, 'the clock advanced through a hitstop').toHaveBeenCalledTimes(1);
    world = { hitstopStart: 0, hitstopUntil: 0 };
    vi.advanceTimersByTime(1000);
    expect(setGameTime, 'the clock did not run again after the hitstop').toHaveBeenCalledTimes(2);
    unmount();
  });

  it('one full day and night takes DAY_LENGTH_SECONDS of real time, and night falls at exactly half of it', () => {
    const { DAY_LENGTH_SECONDS, CYCLE_UNITS, HALF_CYCLE_UNITS, isDayAtUnit } = dayNight;
    const at = () => setGameTime.mock.calls.reduce((t, [step]) => step(t), 0);
    const { unmount } = render(<Host />);
    const half = DAY_LENGTH_SECONDS / 2;
    vi.advanceTimersByTime((half - 1) * 1000);
    expect(isDayAtUnit(at()), `still day one second before dusk (t ${at()})`).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(at(), 'dusk is not at the half-cycle boundary').toBe(HALF_CYCLE_UNITS);
    expect(isDayAtUnit(at())).toBe(false);
    vi.advanceTimersByTime(half * 1000);
    expect(setGameTime, 'ticks in one cycle').toHaveBeenCalledTimes(DAY_LENGTH_SECONDS);
    expect(at(), 'a full cycle of ticks is not one cycle of game time').toBe(CYCLE_UNITS);
    unmount();
  });

  it('clears its interval on unmount — a leaked 1Hz store writer is invisible to a source scan', () => {
    const { unmount } = render(<Host />);
    vi.advanceTimersByTime(1000);
    expect(setGameTime).toHaveBeenCalledTimes(1);
    unmount();
    vi.advanceTimersByTime(10000);
    expect(setGameTime).toHaveBeenCalledTimes(1);
  });
});
