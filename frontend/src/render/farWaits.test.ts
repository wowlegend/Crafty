import { expect, it, vi } from 'vitest';
import { EVENTS } from '../game/eventBus.ts';

it('has what stands far off wait on a phone, and nowhere else', async () => {
  const on = async (coarse: boolean) => {
    vi.resetModules();
    vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
    const { farWaits } = await import('./farWaits.ts'), store = (await import('../store/useGameStore.tsx')).useGameStore;
    store.setState({ hearthLit: false, nightCount: 0 });
    return farWaits;
  };
  expect((await on(false))()).toBe(false);
  const waits = await on(true);
  expect(waits()).toBe(true);
  (await import('../game/eventBus.ts')).emit(EVENTS.kindle);
  expect(waits()).toBe(false);
  vi.unstubAllGlobals();
});
