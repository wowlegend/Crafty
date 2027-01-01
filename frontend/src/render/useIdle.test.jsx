// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useIdle } from './useIdle.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('is over when the player comes back to a page that lay behind another', () => {
  const { result } = renderHook(() => useIdle(true, 30_000));
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(result.current).toBe(true);
  act(() => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  expect(result.current).toBe(false);
});
