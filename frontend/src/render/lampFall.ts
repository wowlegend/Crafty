// lampFall.ts: how the light of a lantern, a window or the fire falls off (render/villageLaid.ts paints it on the houses, render/lampLight.ts on the ground).
import type { Vector3 } from 'three';

export interface Lamp { p: Vector3; reach: number; power: number }

/** A light's fall on a point with normal n: soft at the lamp, gone at its reach, wrapped a little round a form. */
export function fall(l: Lamp, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  const dx = l.p.x - x, dy = l.p.y - y, dz = l.p.z - z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.reach * l.reach) return 0;
  const d = Math.sqrt(d2) || 1e-3;
  const facing = ((dx * nx + dy * ny + dz * nz) / d + 0.3) / 1.3;
  if (facing <= 0) return 0;
  const edge = 1 - d2 / (l.reach * l.reach);
  return l.power * facing * edge * edge / (1 + d2 * 0.22);
}
