// Where nothing grows: the stone a landmark stands on. (The Hearth and its terraces answer for themselves:
// world/homeAnchor.js outpostDistance.) A landmark stands at its chunk's centre (world/shrines.js landmarkAt).
import { isLandmarkChunk } from './landmarks.js';
import { CHUNK_SIZE, chunkOf } from './chunkLayout.js';
import { smoothstep } from './coverBiomes.js';

/** Half the side of a landmark's footing, metres, and how far from it the grass is back to its height. */
const FOOTING = 5.5;
const RUN = 3;

/** 0 on a landmark's footing to 1 clear of it. A hashed chunk whose landmark drowned keeps a bare round of ground. */
export function landmarkClear(x, z) {
  const cx = chunkOf(x), cz = chunkOf(z);
  if (!isLandmarkChunk(cx, cz)) return 1;
  const dx = Math.abs(x - (cx + 0.5) * CHUNK_SIZE), dz = Math.abs(z - (cz + 0.5) * CHUNK_SIZE);
  return smoothstep(0, RUN, Math.hypot(Math.max(0, dx - FOOTING), Math.max(0, dz - FOOTING)));
}
