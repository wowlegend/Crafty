// fishingLoader.ts: fetches the fishing chunk once the world is built, and again until it comes.
import { onceRetrying, surely } from '../utils/late.ts';

const load = onceRetrying(() => import('./fishing.js').then((m) => m.installFishing()));
export const loadFishingSurely = surely(load, 5000);
