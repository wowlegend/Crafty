// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => { localStorage.clear(); vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); });

const small = async (memory?: number) => {
  vi.stubGlobal('navigator', { deviceMemory: memory });
  vi.resetModules();
  return (await import('./small.ts')).SMALL;
};

it('a computer of four gigabytes gets the small files, and one that says nothing of its memory does not', async () => {
  expect([await small(4), await small(8), await small()]).toEqual([true, false, false]);
});

it('a card that holds the lowest tier only gets them from the next visit on, until it holds more', async () => {
  const { keepWeak } = await import('./small.ts');
  keepWeak(true);
  expect(await small(8)).toBe(true);
  keepWeak(false);
  expect(await small(8)).toBe(false);
});
