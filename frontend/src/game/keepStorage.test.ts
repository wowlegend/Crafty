import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const persist = vi.fn(async () => true);
const at = { x: 0, y: 40, z: 0 };
/** A page in a browser of this name, with the real store on a storage of its own. */
async function page(userAgent: string) {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  vi.stubGlobal('navigator', { userAgent, storage: { persist } });
  vi.resetModules();
  const { useGameStore } = await import('../store/useGameStore.tsx');
  return { S: useGameStore.getState, ...await import('./keepStorage.ts') };
}
beforeEach(() => { persist.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); });

it('the browser is asked to spare the worlds once a visit, from the first save that is worth it', async () => {
  const { S } = await page('Mozilla/5.0 Chrome/143.0.0.0 Safari/537.36');
  expect(S().saveActiveWorld(at)).toBe(true);
  expect(persist, 'a world nobody has done anything in').not.toHaveBeenCalled();
  S().addCoins(5);
  for (let i = 0; i < 3; i++) expect(S().saveActiveWorld(at)).toBe(true);
  expect(persist).toHaveBeenCalledTimes(1);
});

it('Firefox, which puts the question to the player, is not asked in the middle of play but when they press Save', async () => {
  const { S, keepStorage } = await page('Mozilla/5.0 (X11; Linux x86_64; rv:147.0) Gecko/20100101 Firefox/147.0');
  S().addCoins(5);
  expect(S().saveActiveWorld(at)).toBe(true);
  expect(persist).not.toHaveBeenCalled();
  keepStorage(true);
  expect(persist).toHaveBeenCalledTimes(1);
});
