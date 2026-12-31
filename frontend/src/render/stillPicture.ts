// stillPicture.ts: when the game's picture need not be drawn again. A player alone who pauses stops their world, and all that would still move is the
// wind, the water and the clouds under a page that lets a fifth of them through: a phone drew that sixty times a second for as long as the page was up.
// So the picture settles, for longer while anything is on its way, and then stands until there is news: from the store, from the canvas itself (its size, a
// model that came: React Three Fiber asks for a frame), or because the page is looked at again. FrameCap.ts draws by it.
//
// Much of the game comes in without a word, from a worker or a late file, and waits for the next frame; and what is asked for in every frame is let go when
// nobody asks: the pictures of the people in front of the player went small in a pause of half a minute, and they were a blur when play went on. So one frame
// is drawn now and then all the same.
import { useGameStore } from '../store/useGameStore.tsx';
import { getInput } from '../input/inputState.ts';
import { isPlayPaused } from '../game/worldClock.ts';
import { faceAwake } from '../game/faceView.ts';
import { building, quietFor } from '../utils/turns.ts';
import { comingBack } from './letGo.ts';
import { lookbookPose } from './lookbookState.ts';
import { pictureAsked } from './snapshot.ts';

/** Frames drawn after the last news: three's TAAU gathers a still picture from about as many, and a sound that fades with the world is gone by then. */
export const SETTLES = 30;
const QUIET_MS = 1000;
/** How often one is drawn of a picture that stands: well within what a body's pictures wait (nearPictures.ts). */
export const NOW_AND_THEN_MS = 2000;

export interface Still {
  news(): void;
  /** Whether a frame at `t` would only show the last one again. */
  stands(t: number): boolean;
  /** Draws one. What the frame itself writes is no news. */
  draw(t: number, frame: () => void): void;
}

/** `stopped`: whether nothing in the world moves, and nothing is still to come. */
export function createStill(stopped: () => boolean): Still {
  let left = SETTLES, drawing = false, drawnAt = -Infinity;
  return {
    news() { if (!drawing) left = SETTLES; },
    stands(t) { if (!stopped()) left = SETTLES; return left === 0 && t - drawnAt < NOW_AND_THEN_MS; },
    draw(t, frame) {
      drawing = true;
      drawnAt = t;
      try { frame(); } finally { drawing = false; }
      if (left > 0) left -= 1;
    },
  };
}

/** Whether the world stands: whoever plays it has paused it, no friend is in it, it is all there, and no picture is asked of it but the player's own. */
export function worldStands(): boolean {
  const s = useGameStore.getState();
  return isPlayPaused(s, getInput().active) && s.worldDrawn && s.isSpawnChunkLoaded && !s.worldWaking && !s.worldReloading && !s.graphicsLost && !lookbookPose() && !pictureAsked() && !faceAwake()
    && !building() && !comingBack() && quietFor() > QUIET_MS;
}

/** Brings `still` the news of the store and of the page. Returns what stops it. */
export function hearNews(still: Still): () => void {
  const off = useGameStore.subscribe((s, was) => { if (s._slotSavedAt === was._slotSavedAt) still.news(); }); // a save shows nothing
  document.addEventListener('visibilitychange', still.news);
  return () => { off(); document.removeEventListener('visibilitychange', still.news); };
}
