// workSounds.ts: what the village's people strike at their work is heard as it is struck: by the time in the move their body plays
// (scripts/art/motion/moves/folk.py), so that no ring comes early or late.
import type { BodyMotion } from '../motion/body.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';

/** Each one's voice, how far off it is still heard, metres, and when in the move it falls, ms, with its pitch. */
const WORK: Readonly<Record<string, { voice: 'anvilRing' | 'malletKnock'; far: number; at: readonly (readonly [ms: number, rate: number])[] }>> = {
  smith: { voice: 'anvilRing', far: 22, at: [[770, 1], [970, 1.03]] },
  mother: { voice: 'malletKnock', far: 15, at: [[490, 1], [1010, 0.97], [1530, 1.05]] },
};

/** After a step of `body`, which stood at `was` ms in its move before it (-1: in no such move). */
export function soundOfWork(who: string | number | undefined, body: BodyMotion, was: number, at: Flat & { y: number }): void {
  const work = WORK[who ?? ''];
  if (!work || body.clip?.name !== 'work' || was < 0) return;
  const now = body.ms, from = now < was ? -1 : was;
  for (const [ms, rate] of work.at) if (ms > from && ms <= now) useGameStore.getState().playSpatialSound?.(work.voice, [at.x, at.y + 0.9, at.z], rate, work.far);
}
