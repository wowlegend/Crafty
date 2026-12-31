// playerPoint.ts: where the player is, for the systems that follow them: the steady eye over the body, written once a frame. The camera is not it: behind the
// hero, or in a beast's form, it is metres off. A lookbook pose clears it, so that its world is placed by the camera (render/lookbookSeam.ts).
import type { Point } from '../types/place.ts';
import { steadyEye } from '../combat/swingOrigin.ts';

const point = { x: 0, y: 0, z: 0 };
let set = false;

/** Write the frame's point from the body's translation. */
export function setPlayerPoint(body: Point) {
  steadyEye(body, point);
  set = true;
}

/** Forget the point, so the readers take the camera (a lookbook pose, an unmounted player). */
export function clearPlayerPoint() {
  set = false;
}

/** The player's point, or `fallback` (the camera's position) while none is set. Read it, never keep it: it moves. */
export function playerPoint<Else extends Readonly<Point> | null | undefined>(fallback: Else): Readonly<Point> | Else {
  return set ? point : fallback;
}
