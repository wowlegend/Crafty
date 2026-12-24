// openWater.ts: where the sea and the rivers stand, for a body in them (player/footing.ts, travel/playerTravel.ts). They
// share one level, and the voxels under it hold no water of their own, so a column is water by its ground alone.
import { SEA_LEVEL } from './oceanProfile.js';
import { surfaceBlockUnderfoot } from './climate.js';
import { seaFaceAt } from './seaFace.ts';
import { useGameStore } from '../store/useGameStore.jsx';

/** Higher over the sea than this, nobody asks: a kite looks for the water this far down before it opens. */
const ASK_M = 12;

/**
 * The height of the drawn water in the column at (x, z), or null for none. `y` is the body's middle, and `roof(up)` whether
 * anything solid stands within `up` metres over it: a tunnel under the sea and a sealed room on its bed are dry. Looked for
 * only up to the sea's level, so ice laid on it (arms/iceWalk.ts) does not dry out the diver below.
 */
export function openWaterFace(x: number, y: number, z: number, roof: (up: number) => boolean): number | null {
  if (y > SEA_LEVEL + ASK_M || !surfaceBlockUnderfoot(x, z).isWater) return null;
  return y < SEA_LEVEL && roof(SEA_LEVEL - y) ? null : seaFaceAt(x, z);
}

const TOLD_KEY = 'crafty_swim_told';
/** A player's first swim in open water says how to dive, which nothing else in the game shows. */
export function sayHowToSwim() {
  try {
    if (localStorage.getItem(TOLD_KEY)) return;
    localStorage.setItem(TOLD_KEY, '1');
  } catch { /* no storage: said again on the next swim */ }
  useGameStore.getState().addNotification?.('notice.swim', 'info');
}
