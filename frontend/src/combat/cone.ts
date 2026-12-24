import type { Flat, Point } from '../types/place.ts';

/** Whether `point` is in the cone of a swing from `origin` toward `dir`, across the ground: within `range` in all three directions, within the whole arc
 *  `angleRad`, and not far over or under it. */
export function isPointInCone(origin: Point, dir: Flat, point: Point, range = 4.5, angleRad = Math.PI / 2): boolean {
  const fLen = Math.hypot(dir.x, dir.z);
  if (fLen === 0) return false;
  const fx = dir.x / fLen;
  const fz = dir.z / fLen;

  const minDot = Math.cos(angleRad / 2);

  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const dz = point.z - origin.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  if (dist > range) return false;
  if (Math.abs(dy) > 2.2) return false;

  const pLen = Math.hypot(dx, dz);
  // Straight over or under it.
  if (pLen === 0) return 0 >= minDot;
  const dot = fx * (dx / pLen) + fz * (dz / pLen);
  return dot >= minDot;
}
