import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { surely } from './late.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('a part whose download is lost is asked for until it comes, less often each time, and then no more', async () => {
  const lost = [true, true, true, false], at: number[] = [], t0 = Date.now();
  await surely(async () => { at.push(Date.now() - t0); if (lost.shift()) throw new Error('offline'); }, 1000)();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(at).toEqual([0, 1000, 3000, 7000]);
});
