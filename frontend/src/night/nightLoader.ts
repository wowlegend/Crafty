// nightLoader.ts — the boot chunk's one door to the First Night's chunk (night/night.js, DECISIONS 2026-11-01 (W3-A PR C)
// item 498): fetched once the world is built, so a player on the title, or in the build before the first frame, never
// pays for it, and installed once.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { onceRetrying, surely } from '../utils/late.ts';

/** The night's chunk, imported once (and again after a failure: onceRetrying) and installed when it arrives. */
export const loadNight = onceRetrying(() => import('./night.js').then((m) => m.installNight()));

/**
 * Fetch the night once the world is built (the store's isSpawnChunkLoaded, which Terrain sets when the spawn chunk
 * stands): at once when it already is, else on the first write that builds it. A failed fetch is silent and made again: the
 * siege itself is in there. `load` is any other part that waits for the world the same way. Returns the unsubscribe.
 */
export function loadNightWhenBuilt(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'> = useGameStore, load: () => Promise<unknown> = surely(loadNight)) {
  const go = (s: GameState) => {
    if (s.isSpawnChunkLoaded) load().catch(() => {});
    return s.isSpawnChunkLoaded;
  };
  if (go(store.getState())) return () => {};
  const off = store.subscribe((s) => { if (go(s)) off(); });
  return off;
}
