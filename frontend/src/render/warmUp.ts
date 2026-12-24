// warmUp.ts — a pool that hides while it holds nothing would have its shader program built on the frame of its first
// burst: a hitch in the middle of a fight, or, where a program is built off the page (stagedDraws.ts), a first blow with no
// sparks. So each one stays in the frame, with no instance to draw, until its program is built: once the world is up, again
// after a tier step, which changes the light count, and again on a card that took a lost one's place.
import { useGameStore } from '../store/useGameStore.jsx';
import { building } from '../utils/turns.ts';
import { onGraphicsBack } from './graphicsBack.ts';

/** Frames a pool is drawn for with nothing left to build: a tier's lights come a frame or two after the tier. */
const WARM_FRAMES = 8;

let card = 0;
onGraphicsBack(() => { card++; });

/** One pool's warm-up. Call the result once a frame: true while the pool must stay visible though it is empty. */
export function makeWarmUp(frames = WARM_FRAMES) {
  let left = frames;
  let tier: string | null = null, on = card;
  return () => {
    const s = useGameStore.getState();
    if (s.qualityTier !== tier || on !== card) { tier = s.qualityTier; on = card; left = frames; }
    if (left <= 0) return false;
    // Before the world is up and drawn the post chain and the world's lights may not be mounted, and either changes the program. And the
    // frames alone say nothing: a pool is drawn last, and stands in line behind all else that is new, two programs at a time.
    if (s.isSpawnChunkLoaded && s.worldDrawn && !building()) left -= 1;
    return true;
  };
}
