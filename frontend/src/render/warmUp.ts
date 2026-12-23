// warmUp.js — a pool that hides while it holds nothing would have its shader program built on the frame of its first
// burst, a hitch in the middle of a fight. So each one stays in the frame, with no instance to draw, until its program
// is built: for a few drawn frames once the world is up, and again after a tier step, which changes the light count.
import { useGameStore } from '../store/useGameStore.jsx';

/** Drawn frames a pool stays in the scene for. */
export const WARM_FRAMES = 8;

/** One pool's warm-up. Call the result once a frame: true while the pool must stay visible though it is empty. */
export function makeWarmUp(frames = WARM_FRAMES) {
  let left = frames;
  let tier: string | null = null;
  return () => {
    const s = useGameStore.getState();
    if (s.qualityTier !== tier) { tier = s.qualityTier; left = frames; }
    if (left <= 0) return false;
    // Before the world is up and drawn the post chain and the world's lights may not be mounted, and either changes the program.
    if (s.isSpawnChunkLoaded && s.worldDrawn) left -= 1;
    return true;
  };
}
