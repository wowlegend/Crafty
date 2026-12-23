// Signature landmark placement (World-Design M6). Pure deterministic coordinate hashing — the same
// seed regenerates the same landmark layout (NEVER Math.random; visual-gate load-bearing). Sparse
// so landmarks read as occasional wayfinding silhouettes, not clutter. Which of them are in sight, and how far
// each carries, is landmarkField.js; only those on LAND exist (shrines.js landmarkAt).
import { CHUNK_SIZE, chunkOf } from './chunkLayout.js';

/** @internal Exported for the tests that enumerate it. */
export const LANDMARK_TYPES = 2; // 0 = Spire (glowing tower), 1 = Sky-arch (monument gateway)

// imul hash (order-independent, well-distributed) -> [0,1). Distinct salt from vegRandom's.
function hash(cx, cz, salt) {
  let h = (0x6d2b79f5 ^ Math.imul(cx | 0, 0x85ebca6b) ^ Math.imul(cz | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x3ad8eb39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ~1.4% of chunks carry a landmark candidate (rarer than the 2.5% dungeon; the LAND gate in the
// render thins it further). With renderDistance 4 (~81 loaded chunks) ~1 reads in view at a time.
export function isLandmarkChunk(cx, cz) {
  return hash(cx, cz, 7) < 0.014;
}

export function landmarkTypeAt(cx, cz) {
  return hash(cx, cz, 19) < 0.5 ? 0 : 1;
}

/** Whether the world column (x, z) lies within `room` metres, at most a chunk and a half, of the middle of a landmark chunk on
 *  both axes. One hashed over the sea holds no landmark (shrines.js landmarkAt) and counts here all the same. */
export function besideLandmark(x, z, room) {
  const cx = chunkOf(x), cz = chunkOf(z);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
    if (Math.max(Math.abs(x - i * CHUNK_SIZE - CHUNK_SIZE / 2), Math.abs(z - j * CHUNK_SIZE - CHUNK_SIZE / 2)) <= room && isLandmarkChunk(i, j)) return true;
  }
  return false;
}
