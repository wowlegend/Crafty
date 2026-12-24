import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const line = vi.hoisted(() => ({ carries: Promise.resolve() }));
vi.mock('../../i18n/zhStrings.ts', async (real) => { await line.carries; return real(); });
const keeps = (settings: object) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(settings) });
/** A page that has fetched no Chinese yet. */
const page = async () => { vi.resetModules(); return { ...await import('../../i18n/i18n.ts'), ...await import('./firstWords.ts'), ...await import('../../store/useGameStore.tsx') }; };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout'] }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('who plays in English waits for nothing', async () => {
  keeps({ locale: 'en', sfxVolume: 0.5 });
  expect((await page()).firstWords()).toBeNull();
});

it('who plays in Chinese reads the title in Chinese from its first picture; over a line that brings nothing it comes after a second all the same', async () => {
  const { firstWords, t, useGameStore } = await page();
  let come = () => {};
  line.carries = new Promise<void>((go) => { come = go; });
  keeps({ locale: 'zh-CN' });
  const slow = firstWords();
  await vi.advanceTimersByTimeAsync(1000);
  await slow;
  expect(t('menu.continue')).toMatch(/Continue/);
  come();
  await firstWords();
  expect([t('menu.continue'), useGameStore.getState().locale]).toEqual(['继续冒险', 'zh-CN']);
});
