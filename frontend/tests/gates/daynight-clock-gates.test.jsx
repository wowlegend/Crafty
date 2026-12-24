// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';

const setGameTime = vi.fn();
let active = true;
let world = {}; // the rest of the store the world clock reads: a hitstop's span

vi.mock('../../src/store/useGameStore', () => ({
  useGameStore: { getState: () => ({ setGameTime, ...world }) },
}));
vi.mock('../../src/input/inputState', () => ({ getInput: () => ({ active }) }));

const { useDayNightClock } = await import('../../src/game/useDayNightClock.js');
const dayNight = await import('../../src/game/dayNight.js');

const Host = ({ isWorldBuilt = true, isAlive = true }) => {
  useDayNightClock({ isWorldBuilt, isAlive });
  return null;
};

beforeEach(() => { vi.useFakeTimers(); setGameTime.mockClear(); active = true; world = {}; });
afterEach(() => { vi.useRealTimers(); });

describe('the clock of the day', () => {
  it('steps the base rate, and 60 units a tick during a dawn rush, landing on the dawn', () => {
    const { unmount } = render(<Host />);
    world = { gameTime: 900, isDay: false, dawnRush: null };
    vi.advanceTimersByTime(1000);
    expect(setGameTime.mock.calls[0][0](900)).toBe(900 + dayNight.GAME_UNITS_PER_SECOND);
    world = { gameTime: 1160, isDay: false, dawnRush: { night: 1, startedAt: 980 } };
    vi.advanceTimersByTime(1000);
    expect(setGameTime.mock.calls[1][0](1160), 'the rush tick overshot the dawn or was not taken').toBe(1200);
    unmount();
  });

  it('stands still while a menu is open, and goes on after it', () => {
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
});
