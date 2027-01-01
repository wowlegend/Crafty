import { worldNow } from './worldClock.ts';

/** Whether the night sent it only now, `at` on the world's clock: whoever meets it later finds it standing there. A friend's clock may run ahead for a moment. */
export const justCame = (at: number | undefined) => { const ago = worldNow() - (at ?? -Infinity); return ago >= 0 && ago < 5000; };
