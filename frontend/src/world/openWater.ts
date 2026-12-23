// openWater.ts: where the sea and the rivers stand, for a body in them (Components.jsx, travel/playerTravel.js). They
// share one level, and the voxels under it hold no water of their own, so a column is water by its ground alone.
import { SEA_LEVEL, waveHeight } from './oceanProfile.js';
import { surfaceBlockUnderfoot } from './climate.js';
import { useGameStore } from '../store/useGameStore.jsx';

/** Higher over the sea than this, nobody asks: a kite looks for the water this far down before it opens. */
const ASK_M = 12;

// The clock of the waves the plain sea draws, or null where the sea is drawn some other way: its swell is not known here,
// and a swimmer rides the level it rolls about.
let waves: number | null = null;
/** render/Ocean.jsx, on each frame it draws. */
export function setWaveClock(seconds: number | null) { waves = seconds; }

/**
 * The height of the water in the column at (x, z), or null for none. `y` is the body's middle, and `roof(up)` whether
 * anything solid stands within `up` metres over it: a tunnel under the sea and a sealed room on its bed are dry.
 */
export function openWaterFace(x: number, y: number, z: number, roof: (up: number) => boolean): number | null {
  if (y > SEA_LEVEL + ASK_M || !surfaceBlockUnderfoot(x, z).isWater) return null;
  const face = waves === null ? SEA_LEVEL : SEA_LEVEL + waveHeight(x, z, waves);
  return y < face && roof(face - y) ? null : face;
}

const TOLD_KEY = 'crafty-swam';
/** A player's first swim in open water says how to dive, which nothing else in the game shows. */
export function sayHowToSwim() {
  try {
    if (localStorage.getItem(TOLD_KEY)) return;
    localStorage.setItem(TOLD_KEY, '1');
  } catch { /* no storage: said again on the next swim */ }
  useGameStore.getState().addNotification?.('notice.swim', 'info');
}
