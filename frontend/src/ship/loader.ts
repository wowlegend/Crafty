// loader.ts — the boot chunk's one door to the ship's own (install.ts): fetched once the world stands, and again until it comes.
import { onceRetrying } from '../ui/panels/lazyPanels.js';

const load = onceRetrying(() => import('./install.ts').then((m) => { m.installShip(); return m; })) as () => Promise<unknown>;
export const loadShipSurely = (wait = 4000): Promise<unknown> => load().catch(() => { setTimeout(() => loadShipSurely(Math.min(60000, wait * 2)), wait); });
