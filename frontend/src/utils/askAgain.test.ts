import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askAgain } from './askAgain.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('a download that is lost is asked for again until it comes', async () => {
  let asked = 0;
  const got = askAgain(async () => { asked += 1; if (asked < 3) throw new Error('offline'); return 'the wolf'; });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await got).toBe('the wolf');
  expect(asked).toBe(3);
});

it('gives up in the end, and says why', async () => {
  const ask = vi.fn(async () => { throw new Error('404'); });
  const got = askAgain(ask).catch((e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await got).toBe('404');
  expect(ask).toHaveBeenCalledTimes(5);
});
