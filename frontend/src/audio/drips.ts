// drips.ts: water that falls from a cave's roof, now and then, near and far (render/SpatialAudioController.ts plays it, and the cave answers it).
import type { Point } from '../types/place.ts';

/** From one drop to the next, seconds, as it comes out over many: a drop is as likely at one moment as at any other, so two may fall together and
 *  then none for half a minute. */
const MEAN_S = 7;
const NEAR_M = 3, FAR_M = 16, UNDER_EAR_M = 1;
/** How far off one is still whole: over a step of one's own near by, and hardly there at the far end. */
export const DROP_WHOLE_M = 2;

const drop = { at: { x: 0, y: 0, z: 0 }, rate: 1 };
/** Asked each frame, `dt` seconds on in a cave, with the ear at `ear`: the drop that falls now, the same object every time, or null. */
export function makeDrips(random = Math.random) {
  const gap = () => -MEAN_S * Math.log(1 - random());
  let left = gap();
  return (dt: number, ear: Readonly<Point>): Readonly<typeof drop> | null => {
    if (!(dt > 0) || (left -= dt) > 0) return null;
    left = gap();
    const way = random() * Math.PI * 2, far = NEAR_M + (FAR_M - NEAR_M) * random();
    Object.assign(drop.at, { x: ear.x + Math.cos(way) * far, y: ear.y - UNDER_EAR_M, z: ear.z + Math.sin(way) * far });
    drop.rate = 1.1 + 0.9 * random();
    return drop;
  };
}
