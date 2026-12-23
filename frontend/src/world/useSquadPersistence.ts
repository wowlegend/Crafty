import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { installSquadPersistence } from './squadPersistence.js';
import { loadCreatures } from '../creatures/creatureLoader.js';

/** The bound squad's roster and its bodies kept as one while the scene is mounted, and the bodies rebuilt at the player
 *  from the loaded world's roster (squadPersistence.js). The world loads before the first render, so the first rebuild is
 *  the loaded squad. Saved creatures wait for the roster's chunk, so a squad holding any fetches it at once rather than
 *  after the world builds. */
export function useSquadPersistence() {
  useEffect(() => installSquadPersistence(useGameStore, { onWaiting: () => { loadCreatures().catch(() => {}); } }), []);
}
