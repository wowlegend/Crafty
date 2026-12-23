// loader.ts — the boot chunk's one door to the ship's own (install.ts): fetched once the world stands, and again until it comes.
import { onceRetrying, surely } from '../utils/late.ts';

const load = onceRetrying(() => import('./install.ts').then((m) => { m.installShip(); return m; })) as () => Promise<unknown>;
export const loadShipSurely = surely(load);
