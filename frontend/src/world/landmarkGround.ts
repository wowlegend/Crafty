// landmarkGround.ts: the ground a landmark keeps for itself, for whatever grows things (the terrain worker's trees and
// meadow). Pure but for the climate sampler's seed (world/climate.js seedClimate): the worker seeds its own.
import { landmarkAt } from './shrines.ts';
import { isLandmarkChunk } from './landmarks.ts';
import { landmarkStanding } from './landmarkField.ts';
import { LANDMARK_DESIGNS } from './landmarkDesigns.ts';
import { blightHeartSite } from './blightHeart.ts';

const CHUNK = 16;
const LAIR = blightHeartSite();
const WIDEST = Math.max(...Object.values(LANDMARK_DESIGNS).map((d) => d.reach));

/** Is (x, z) under a landmark's walls or floor (or in the Blight Heart's lair), where no tree may stand? */
export function onLandmarkGround(x: number, z: number) {
  if (Math.hypot(x - LAIR.x, z - LAIR.z) < LANDMARK_DESIGNS.lair.reach) return true;
  const r = Math.ceil(WIDEST / CHUNK);
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      if (!isLandmarkChunk(cx + dx, cz + dz)) continue;
      const s = landmarkAt(cx + dx, cz + dz);
      if (!s) continue;
      const d = Math.hypot(s.worldX - x, s.worldZ - z);
      if (d < WIDEST && d < LANDMARK_DESIGNS[landmarkStanding(s).kind].reach) return true;
    }
  }
  return false;
}

/** The floors a landmark lays in chunk (cx, cz): no grass grows through one. */
export function landmarkFloors(cx: number, cz: number) {
  const out: { x: number; z: number; r: number }[] = [];
  if (Math.hypot(cx * CHUNK + CHUNK / 2 - LAIR.x, cz * CHUNK + CHUNK / 2 - LAIR.z) < LANDMARK_DESIGNS.lair.floor + CHUNK * 2) out.push({ ...LAIR, r: LANDMARK_DESIGNS.lair.floor });
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const s = isLandmarkChunk(cx + dx, cz + dz) ? landmarkAt(cx + dx, cz + dz) : null;
      if (s) out.push({ x: s.worldX, z: s.worldZ, r: LANDMARK_DESIGNS[landmarkStanding(s).kind].floor });
    }
  }
  return out;
}
