import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** The browser's store as far as one thing is read from it: `open` lets it open. */
const store = { open: () => {}, read: 0 };
const answers = (result: unknown) => { const r = { result, onsuccess: null as (() => void) | null }; queueMicrotask(() => r.onsuccess?.()); return r; };
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  store.read = 0;
  vi.stubGlobal('IDBKeyRange', { bound: () => ({}) });
  vi.stubGlobal('indexedDB', { open: () => {
    const db = { transaction: () => ({ objectStore: () => ({ get: () => { store.read += 1; return answers('kept'); }, put() {} }) }) }, r = { result: db, onsuccess: null as (() => void) | null };
    store.open = () => r.onsuccess?.();
    return r;
  } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('a store that does not open is waited for once and not by every ask, and is read from the moment it does', async () => {
  const { shelf } = await import('./kept.ts'), works = shelf('works', 'https://x/assets/helper.worker-abcdefgh.js', 'all'), start = Date.now();
  const ask = (name: string) => { const got = works.one(name).then((was) => [was, Date.now() - start]); void vi.advanceTimersByTimeAsync(10_000); return got; };
  const [, first] = await ask('a'), before = Date.now() - start;
  expect(first).toBeLessThanOrEqual(2000);
  expect(await ask('b'), 'at once').toEqual([undefined, before]);
  store.open();
  await vi.advanceTimersByTimeAsync(1);
  expect((await ask('c'))[0]).toBe('kept');
});
