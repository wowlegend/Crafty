import { it, expect, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { forgetLoad } from '../../src/game/worldBoot.js';

// The worker starts with the page and is handed to the store once, so a load that throws must leave it there: without it the
// next world stood with none of its player's blocks.
it('a world that fails to load leaves the page its terrain worker, back on the page\'s own land', () => {
  const worker = { postMessage: vi.fn() };
  const store = useGameStore;
  const own = store.getState().worldSeed;
  store.getState().setTerrainWorker(worker);
  store.setState({ worldSeed: own + 1, worldBlocks: new Map([['1_2_3', 4]]) });
  forgetLoad(store);
  expect(store.getState().terrainWorker).toBe(worker);
  expect(worker.postMessage).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(worker.postMessage.mock.calls[0])).toContain(String(own));
  expect(store.getState().worldBlocks.size).toBe(0);
});

it('and it leaves what the device was measured to hold, and a first Hearth cold', () => {
  vi.stubGlobal('localStorage', { getItem: () => null }); // nobody has played here yet
  const measured = { qualityTier: 'high', qualityCeiling: 'high', renderDistancePin: 'high' };
  useGameStore.setState({ ...measured, hearthLit: true, coins: 40 });
  forgetLoad(useGameStore);
  vi.unstubAllGlobals();
  expect(useGameStore.getState()).toMatchObject({ ...measured, hearthLit: false, coins: 0 });
});
