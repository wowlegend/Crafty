// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useGameStore } from '../../store/useGameStore.jsx';

const loadEnding = vi.hoisted(() => vi.fn());
vi.mock('./ending.ts', () => ({ loadEnding, closeEnding: () => useGameStore.setState({ endingPending: false }) }));

const S = () => useGameStore.getState();
/** A page's own slot: a chunk once loaded stays loaded for the page. */
const mount = async () => { vi.resetModules(); vi.doMock('../../store/useGameStore', () => ({ useGameStore })); const { EndingSlot } = await import('./EndingSlot.tsx'); render(<EndingSlot />); };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'error').mockImplementation(() => {}); useGameStore.setState({ endingPending: true, isAlive: true, addNotification: vi.fn() }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('where the ending shows', () => {
  it('comes after a chunk that failed once', async () => {
    loadEnding.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ EndingScreen: () => <p>the ending</p> });
    await mount();
    await pass(50);
    expect(screen.queryByText('the ending')).toBeNull();
    await pass(1000);
    expect(screen.getByText('the ending')).toBeTruthy();
    expect(S().endingPending).toBe(true);
  });

  it('gives the game back, and says it was won, when the chunk never comes', async () => {
    loadEnding.mockReset().mockRejectedValue(new Error('404'));
    await mount();
    for (let i = 0; i < 10; i++) await pass(1000);
    expect(S().endingPending, 'the player is left behind an empty screen').toBe(false);
    expect(S().addNotification).toHaveBeenCalledWith('ending.unloaded', 'success');
    expect(loadEnding).toHaveBeenCalledTimes(3);
  });

  it('waits for a player who fell before the treasure was taken', async () => {
    loadEnding.mockReset().mockResolvedValue({ EndingScreen: () => <p>the ending</p> });
    useGameStore.setState({ isAlive: false });
    await mount();
    await pass(100);
    expect(screen.queryByText('the ending')).toBeNull();
    act(() => useGameStore.setState({ isAlive: true }));
    await pass(100);
    expect(screen.getByText('the ending')).toBeTruthy();
  });
});
