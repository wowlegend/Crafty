/** Where on the screen a hit came from: 0 ahead (the top), +pi/2 right, -pi/2 left, pi behind. */
import type { Flat, Place } from '../types/place.ts';

const cx = (p: Place | Flat) => ('x' in p ? p.x : p[0]);
const cz = (p: Place | Flat) => ('z' in p ? p.z : p[2]);

export function hitDirection(playerPos: Place | Flat | null | undefined, sourcePos: Place | Flat | null | undefined, cameraYaw: number | null | undefined): number | null {
  if (!playerPos || !sourcePos) return null;
  const dx = cx(sourcePos) - cx(playerPos);
  const dz = cz(sourcePos) - cz(playerPos);
  if (dx === 0 && dz === 0) return 0;
  const s = Math.sin(cameraYaw || 0), c = Math.cos(cameraYaw || 0);
  const forward = -dx * s - dz * c; // d . forward(-sin,-cos)
  const right = dx * c - dz * s;     // d . right(cos,-sin)
  return Math.atan2(right, forward);
}
