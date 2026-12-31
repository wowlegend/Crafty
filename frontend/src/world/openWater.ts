// openWater.ts: where the sea and the rivers stand, for a body in them (player/footing.ts, travel/playerTravel.ts). They
// share one level, and the voxels under it hold no water of their own, so a column is water by its ground alone.
import { SEA_LEVEL } from './oceanProfile.js';
import { surfaceBlockUnderfoot } from './climate.js';
import { seaFaceAt } from './seaFace.ts';
import { floods } from './wreckHere.ts';
import { poolHolds } from './grottoHere.ts';
import { iceBears } from './winterIce.ts';
import { useGameStore } from '../store/useGameStore.jsx';

/** Higher over the sea than this, nobody asks: a kite looks for the water this far down before it opens. */
const ASK_M = 12;

/**
 * Whether the column at (x, z) holds water for a body whose middle is at `y`. `roof(up)` says whether anything solid stands within `up` metres over it: a
 * tunnel under the sea and a sealed room on its bed are dry. Looked for only up to the sea's level, so ice laid on it (arms/iceWalk.ts) does not dry out the
 * diver below. A ship that went down is full of water, whatever is over one there, and so is the pool of a grotto.
 * Whoever leaps on the ice of a long winter leaps on ice.
 */
export const openWaterHere = (x: number, y: number, z: number, roof: (up: number) => boolean) =>
  y <= SEA_LEVEL + ASK_M && surfaceBlockUnderfoot(x, z).isWater && !iceBears(x, z, y - 0.9) && !(y < SEA_LEVEL && !floods(x, y, z) && !poolHolds(x, y, z) && roof(SEA_LEVEL - y));
/** The height of the drawn water there, or null for none. */
export const openWaterFace = (x: number, y: number, z: number, roof: (up: number) => boolean): number | null => (openWaterHere(x, y, z, roof) ? seaFaceAt(x, z) : null);

const TOLD_KEY = 'crafty_swim_told';
/** A player's first swim in open water says how to dive, which nothing else in the game shows. */
export function sayHowToSwim() {
  try {
    if (localStorage.getItem(TOLD_KEY)) return;
    localStorage.setItem(TOLD_KEY, '1');
  } catch { /* no storage: said again on the next swim */ }
  useGameStore.getState().addNotification?.('notice.swim', 'info');
}
