// landmarkGround.ts: the ground a landmark keeps for itself, for whatever grows things (the terrain worker's trees and
// meadow). Pure but for the climate sampler's seed (world/climate.ts seedClimate): the worker seeds its own.
import { CHUNK_SIZE } from './chunkLayout.ts';
import { landmarkAt } from './shrines.ts';
import { isLandmarkChunk } from './landmarks.ts';
import { landmarkStanding } from './landmarkField.ts';
import { LANDMARK_DESIGNS } from './landmarkDesigns.ts';
import { blightHeartSite } from './blightHeart.ts';

const LAIR = blightHeartSite();
const WIDEST = Math.max(...Object.values(LANDMARK_DESIGNS).map((d) => d.reach));

/** Is (x, z) under a landmark's walls or floor (or in the Blight Heart's lair), where no tree may stand? */
export function onLandmarkGround(x: number, z: number) {
  if (Math.hypot(x - LAIR.x, z - LAIR.z) < LANDMARK_DESIGNS.lair.reach) return true;
  const r = Math.ceil(WIDEST / CHUNK_SIZE);
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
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
  if (Math.hypot(cx * CHUNK_SIZE + CHUNK_SIZE / 2 - LAIR.x, cz * CHUNK_SIZE + CHUNK_SIZE / 2 - LAIR.z) < LANDMARK_DESIGNS.lair.floor + CHUNK_SIZE * 2) out.push({ ...LAIR, r: LANDMARK_DESIGNS.lair.floor });
  for (let dz = -2; dz <= 2; dz++) { // the widest is a warm spring's, 26 m from the middle of its chunk
    for (let dx = -2; dx <= 2; dx++) {
      const s = isLandmarkChunk(cx + dx, cz + dz) ? landmarkAt(cx + dx, cz + dz) : null;
      if (s) out.push({ x: s.worldX, z: s.worldZ, r: LANDMARK_DESIGNS[landmarkStanding(s).kind].floor });
    }
  }
  return out;
}
