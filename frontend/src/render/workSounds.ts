// workSounds.ts: what the village's people strike at their work is heard as it is struck: by the time in the move their body plays
// (scripts/art/motion/moves/folk.py), so that no ring comes early or late.
import type { BodyMotion } from '../motion/body.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';

/** By who and in which move: its voice, how far off it is still heard, metres, and when in the move it falls, ms, with its pitch. */
const WORK: Readonly<Record<string, { voice: 'anvilRing' | 'malletKnock' | 'clap'; far: number; at: readonly (readonly [ms: number, rate: number])[] }>> = {
  'smith work': { voice: 'anvilRing', far: 22, at: [[770, 1], [970, 1.03]] },
  'mother work': { voice: 'malletKnock', far: 15, at: [[490, 1], [1010, 0.97], [1530, 1.05]] },
  'healer cheer': { voice: 'clap', far: 20, at: [[234, 1], [494, 1.04], [763, 0.97], [1000, 1.02], [1264, 1], [1524, 0.96], [1793, 1.03], [2030, 1], [2306, 0.98]] },
};

/** After a step of `body`, which stood at `was` ms in its move before it (-1: in none, or in another). */
export function soundOfWork(who: string | number | undefined, body: BodyMotion, was: number, at: Flat & { y: number }): void {
  const work = was < 0 ? undefined : WORK[`${who} ${body.clip?.name}`];
  if (!work) return;
  const now = body.ms, from = now < was ? -1 : was;
  for (const [ms, rate] of work.at) if (ms > from && ms <= now) useGameStore.getState().playSpatialSound?.(work.voice, [at.x, at.y + 0.9, at.z], rate, work.far);
}
