import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EVENTS, emit } from '../game/eventBus.ts';
import { FIRST_KINDS, LONE_KINDS } from '../game/spawnWeights.ts';
import { firstBlow, kindsYet } from './firstBlow.ts';
import { useGameStore } from './useGameStore.tsx';

beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); });
afterEach(() => { vi.useRealTimers(); useGameStore.setState({ hearthLit: true, nightCount: 0 }); });
const came = async (p: Promise<void>, ms = 0) => { let is = false; void p.then(() => { is = true; }); await vi.advanceTimersByTimeAsync(ms); return is; };

it('holds back what a new player does not miss until they have struck, and nothing from who has played here', async () => {
  useGameStore.setState({ hearthLit: true, nightCount: 0 });
  expect(await came(firstBlow())).toBe(true);
  useGameStore.setState({ hearthLit: false });
  const waits = firstBlow();
  expect(await came(waits, 60_000)).toBe(false);
  expect(kindsYet(useGameStore.getState())).toBe(LONE_KINDS);
  emit(EVENTS.kindle);
  expect(await came(waits)).toBe(true);
  expect(await came(firstBlow()), 'and not again').toBe(true);
  expect(kindsYet(useGameStore.getState())).toBe(FIRST_KINDS);
  useGameStore.setState({ nightCount: 2 });
  expect(kindsYet(useGameStore.getState())).toBe(null);
});

it('waits two minutes at most', async () => {
  const fresh = await import('./firstBlow.ts'), store = (await import('./useGameStore.tsx')).useGameStore;
  store.setState({ hearthLit: false, nightCount: 0 });
  const waits = fresh.firstBlow();
  expect(await came(waits, 119_000)).toBe(false);
  expect(await came(waits, 1_500)).toBe(true);
});
