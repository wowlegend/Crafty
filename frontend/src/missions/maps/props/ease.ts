// ease.ts: a number that goes where it is told in its own time, on the world's clock, so a thing already open when it is first drawn is open.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../../../game/worldClock.js';

/**
 * Calls `draw(k)` on the first frame and each frame that `k` moves, on its way (`seconds` from 0 to 1) to `to`. A `draw` that answers
 * false has nothing to move yet (its model is still coming) and is asked again.
 */
export function useGoing(to: number, seconds: number, draw: (k: number) => unknown) {
  const k = useRef<number | null>(null);
  useFrame((_, delta) => {
    if (k.current === null) { if (draw(to) !== false) k.current = to; return; }
    if (k.current === to) return;
    const step = (worldDelta(delta) as number) / seconds;
    k.current = k.current < to ? Math.min(to, k.current + step) : Math.max(to, k.current - step);
    draw(k.current);
  });
}
/** Goes past its end a little and settles: a heavy lid, a gate. */
export const settle = (k: number) => { const t = 1 - k; return 1 - t * t * (1 - 2.2 * k * t); };
