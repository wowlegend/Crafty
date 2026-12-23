// playerPoint.js — where the player is, for the systems that follow them: the steady eye over the body (W3-A B1).
//
// Those systems (PositionTracker's store.playerPosition, the XP orbs, the loot magnet, the spawner's ring) read the
// camera, which in first person is the eye. In a beast form the camera holds 4.5 m behind the body (game/transformCam.js
// heldPose), and a magnet pulling orbs to the camera, or a playerPosition there, would be 4.5 m off the player. The
// Player loop writes the body's steady eye here once a frame; the readers take it, and the camera only while it is
// unset: capture and a lookbook pose clear it, so those keep their camera-placed world (render/lookbookSeam.js).
import type { Point } from '../types/place.ts';
import { steadyEye } from '../combat/swingOrigin.ts';

const point = { x: 0, y: 0, z: 0 };
let set = false;

/** Write the frame's point from the body's translation. */
export function setPlayerPoint(body: Point) {
  steadyEye(body, point);
  set = true;
}

/** Forget the point, so the readers take the camera (capture, a lookbook pose, an unmounted player). */
export function clearPlayerPoint() {
  set = false;
}

/** The player's point, or `fallback` (the camera's position) while none is set. Read it, never keep it: it moves. */
export function playerPoint<Else extends Readonly<Point> | null | undefined>(fallback: Else): Readonly<Point> | Else {
  return set ? point : fallback;
}
