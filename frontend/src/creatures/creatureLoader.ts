// creatureLoader.ts — the boot chunk's one door to the creature roster's chunk (creatures/creatureChunk.js), fetched once
// the world is built (night/nightLoader.js loadNightWhenBuilt) and installed once.
import { useGameStore } from '../store/useGameStore.jsx';
import { onceRetrying } from '../ui/panels/lazyPanels.js';

/** The roster's chunk, imported once (and again after a failure: onceRetrying) and installed when it arrives. */
export const loadCreatures = onceRetrying(() => import('./creatureChunk.ts').then((m) => m.installCreatures(useGameStore)));
