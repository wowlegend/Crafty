// standAside.ts: one's own creature never stands in the picture. Whichever of them comes between the lens and the hero, or right before the hero's own eyes, is drawn as a
// breath of itself until it is out of the way. The hole every body has round the hero (seeThroughNode.ts) was not enough: a grown pup beside it still filled half a fight.
import { Vector3, type PerspectiveCamera } from 'three';
import { sightline } from './seeThrough.ts';

/** How much of one in the way is not drawn, and how close one is before the hero's own eyes, metres past its own side. */
const THIN = 0.92, CLOSE_M = 1.1, READ_M = 8.5;
const _v = new Vector3();

/** Whether a body whose middle is at `at`, `r` metres long from there, is in the way. `reads`: there are stones to be read before the hero (the Rift's powers), and one that stands before
 *  those hides them. */
export function inTheWay(camera: PerspectiveCamera, at: Vector3, r: number, reads = false): boolean {
  const s = sightline.value;
  _v.copy(at).applyMatrix4(camera.matrixWorldInverse);
  if (reads && _v.z < 0 && _v.z > -READ_M && Math.abs(_v.x) - r < -_v.z * 0.45) return true;
  if (s.w < 0.5) return _v.z < r * 0.5 && _v.length() < r + CLOSE_M;
  const far = Math.max(0.001, Math.hypot(s.x, s.y, s.z)), along = (_v.x * s.x + _v.y * s.y + _v.z * s.z) / far, off = Math.sqrt(Math.max(0, _v.lengthSq() - along * along));
  return along > -r * 0.5 && along < far - Math.max(0.4, r * 0.45) && off < r * 0.7 + 0.6 * Math.max(0.35, along / far);
}
/** How thin it is drawn now, 0 for whole, from how thin it was `dt` seconds ago. */
export function thins(was: number, inWay: boolean, dt: number): number {
  const now = was + ((inWay ? THIN : 0) - was) * (1 - Math.exp(-dt * 9));
  return !inWay && now < 0.02 ? 0 : now;
}
