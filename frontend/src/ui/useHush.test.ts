// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { HUSH_MS, useHush } from './useHush.ts';
import { stance } from '../game/stanceState.ts';
import { useGameStore } from '../store/useGameStore';

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const fire = (e: Event) => act(() => { window.dispatchEvent(e); });

beforeEach(() => {
  vi.useFakeTimers();
  useGameStore.setState({ playerHealth: 100, maxHealth: 100, controlsSeen: true, targetEntity: null });
});
afterEach(() => { vi.useRealTimers(); stance.engaged = false; });

describe('the screen clears for a player who stands and looks', () => {
  it('after a while, looking round does not bring it back, and a key does at once', () => {
    const { result } = renderHook(() => useHush(true, false));
    wait(HUSH_MS - 1000);
    expect(result.current).toBe(false);
    wait(2000);
    expect(result.current).toBe(true);
    fire(new MouseEvent('mousemove'));
    expect(result.current).toBe(true);
    fire(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(result.current).toBe(false);
    wait(HUSH_MS * 2);
    expect(result.current, 'a player walking with the key held').toBe(false);
  });

  it('never in a fight, hurt, or before the first keys are learnt', () => {
    const { result } = renderHook(() => useHush(true, false));
    stance.engaged = true;
    wait(HUSH_MS * 2);
    expect(result.current).toBe(false);
    stance.engaged = false;
    act(() => useGameStore.setState({ playerHealth: 40 }));
    wait(HUSH_MS * 2);
    expect(result.current).toBe(false);
    act(() => useGameStore.setState({ playerHealth: 100, controlsSeen: false, controlsCardDone: false }));
    wait(HUSH_MS * 2);
    expect(result.current).toBe(false);
  });
});
