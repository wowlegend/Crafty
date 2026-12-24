// stillPicture.ts: when the game's picture need not be drawn again. A player alone who pauses stops their world, and all that would still move is the
// wind, the water and the clouds under a page that lets a fifth of them through: a phone drew that sixty times a second for as long as the page was up.
// So the picture settles, for longer while anything is on its way, and then stands until there is news: from the store, from the canvas itself (its size, a
// model that came: React Three Fiber asks for a frame), or because the page is looked at again. FrameCap.ts draws by it.
import { useGameStore } from '../store/useGameStore.tsx';
import { getInput } from '../input/inputState.ts';
import { isPlayPaused } from '../game/worldClock.ts';
import { building, quietFor } from '../utils/turns.ts';
import { lookbookPose } from './lookbookState.ts';

/** Frames drawn after the last news: three's TAAU gathers a still picture from about as many, and a sound that fades with the world is gone by then. */
export const SETTLES = 30;
const QUIET_MS = 1000;

export interface Still {
  news(): void;
  /** Whether one more frame would only show the last one again. */
  stands(): boolean;
  /** Draws one. What the frame itself writes is no news. */
  draw(frame: () => void): void;
}

/** `stopped`: whether nothing in the world moves, and nothing is still to come. */
export function createStill(stopped: () => boolean): Still {
  let left = SETTLES, drawing = false;
  return {
    news() { if (!drawing) left = SETTLES; },
    stands() { if (!stopped()) left = SETTLES; return left === 0; },
    draw(frame) {
      drawing = true;
      try { frame(); } finally { drawing = false; }
      if (left > 0) left -= 1;
    },
  };
}

/** Whether the world stands: whoever plays it has paused it, no friend is in it, it is all there, and no picture is asked of it but the player's own. */
export function worldStands(): boolean {
  const s = useGameStore.getState();
  return isPlayPaused(s, getInput().active) && s.worldDrawn && s.isSpawnChunkLoaded && !s.worldWaking && !s.worldReloading && !s.graphicsLost && !lookbookPose()
    && !building() && quietFor() > QUIET_MS;
}

/** Brings `still` the news of the store and of the page. Returns what stops it. */
export function hearNews(still: Still): () => void {
  const off = useGameStore.subscribe((s, was) => { if (s._slotSavedAt === was._slotSavedAt) still.news(); }); // a save shows nothing
  document.addEventListener('visibilitychange', still.news);
  return () => { off(); document.removeEventListener('visibilitychange', still.news); };
}
