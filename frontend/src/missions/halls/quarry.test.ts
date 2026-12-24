import { afterEach, expect, it, vi } from 'vitest';

/** The line, as it is while a hall is asked for: whether its mason's script comes over it, and how often the page's own copy is lost. */
const line = vi.hoisted(() => ({ mason: false, lost: 0 }));
vi.mock('./halls.worker.ts?worker', () => ({ default: class {
  onerror: ((e: unknown) => void) | null = null; onmessage: ((e: unknown) => void) | null = null;
  postMessage(name: string) { setTimeout(() => (line.mason ? this.onmessage?.({ data: { name, work: `the mason's ${name}` } }) : this.onerror?.({}))); }
  terminate() {}
} }));
vi.mock('../../utils/askAgain.ts', async (real) => {
  const own = await real<typeof import('../../utils/askAgain.ts')>();
  return { ...own, untilItComes: (ask: () => Promise<unknown>) => own.untilItComes(async () => { if (line.lost-- > 0) throw new Error('Failed to fetch dynamically imported module'); return ask(); }) };
});
vi.mock('./makers.ts', () => ({ WORKS: { mirrorDoor: () => 'the page\'s mirrorDoor' } }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });
const asked = async (secs: number) => {
  let came: unknown = null;
  vi.useFakeTimers();
  vi.stubGlobal('Worker', class {});
  const { workOf } = await import('./quarry.ts');
  const hall = workOf('mirrorDoor').then((w) => came = w);
  await vi.advanceTimersByTimeAsync(secs * 1000);
  return { came: () => came, hall };
};

it('a hall asked for while the line is down comes once it is back', async () => {
  line.mason = false;
  const { came } = await asked(6);
  expect(came()).toBeNull();
  line.mason = true;
  await vi.advanceTimersByTimeAsync(9000);
  expect(came()).toBe('the mason\'s mirrorDoor');
});

it('with no mason to be had the page makes it, however often its own copy was lost first', async () => {
  Object.assign(line, { mason: false, lost: 7 });
  const { hall } = await asked(120);
  expect(await hall).toBe('the page\'s mirrorDoor');
});
