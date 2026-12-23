// fishingLoader.ts: fetches the fishing chunk once the world is built, and again until it comes.
import { onceRetrying } from '../ui/panels/lazyPanels.js';

const load = onceRetrying(() => import('./fishing.js').then((m) => m.installFishing()));
export const loadFishingSurely = (wait = 5000): Promise<unknown> => load().catch(() => { setTimeout(() => loadFishingSurely(Math.min(60000, wait * 2)), wait); });
