// ArmsSlot.tsx: mounts the arms' chunk once the world is up. Until it is in, a swing hits as it does and leaves no picture.
import { lazySlot } from '../utils/late.ts';

export const ArmsSlot = lazySlot(() => import('./ArmsVfx.tsx').then((m) => ({ default: m.ArmsVfx })));
