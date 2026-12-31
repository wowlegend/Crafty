import { afterEach, expect, it, vi } from 'vitest';

/** How often the page's own copy is lost on the way. */
const line = vi.hoisted(() => ({ lost: 0 }));
vi.mock('../../utils/helpers.ts', () => ({ helper: () => new (class {
  onerror: ((e: unknown) => void) | null = null;
  postMessage() { setTimeout(() => { this.onerror?.({}); }); }
  terminate() {}
})() }));
vi.mock('../../utils/askAgain.ts', async (real) => {
  const own = await real<typeof import('../../utils/askAgain.ts')>();
  return { ...own, untilItComes: (ask: () => Promise<unknown>) => own.untilItComes(async () => { if (line.lost-- > 0) throw new Error('Failed to fetch dynamically imported module'); return ask(); }) };
});
vi.mock('./makers.ts', () => ({ WORKS: { mirrorDoor: () => 'the page\'s mirrorDoor' } }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });

it('with no mason to be had the page makes it, however often its own copy was lost first', async () => {
  line.lost = 7;
  vi.useFakeTimers();
  vi.stubGlobal('Worker', class {});
  const { workOf } = await import('./quarry.ts'), hall = workOf('mirrorDoor');
  await vi.advanceTimersByTimeAsync(120_000);
  expect(await hall).toBe('the page\'s mirrorDoor');
});
