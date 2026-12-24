// Signature landmark placement (World-Design M6). Pure deterministic coordinate hashing — the same
// seed regenerates the same landmark layout (NEVER Math.random). Sparse
// so landmarks read as occasional wayfinding silhouettes, not clutter. Which of them are in sight, and how far
// each carries, is landmarkField.ts; only those on LAND exist (shrines.ts landmarkAt).

// imul hash (order-independent, well-distributed) -> [0,1). Distinct salt from vegRandom's.
function hash(cx: number, cz: number, salt: number) {
  let h = (0x6d2b79f5 ^ Math.imul(cx | 0, 0x85ebca6b) ^ Math.imul(cz | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x3ad8eb39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ~1.4% of chunks carry a landmark candidate (rarer than the 2.5% dungeon; the LAND gate in the
// render thins it further). With renderDistance 4 (~81 loaded chunks) ~1 reads in view at a time.
export function isLandmarkChunk(cx: number, cz: number) {
  return hash(cx, cz, 7) < 0.014;
}

/** Chunks to every side of a great landmark that hold no other: a whale's bones lie 40 m out from their middle, and shrines stood in them. */
const ROOM = 3;
/** Whether a site has room for a great landmark. */
export function hasRoom(cx: number, cz: number) {
  for (let dz = -ROOM; dz <= ROOM; dz++) for (let dx = -ROOM; dx <= ROOM; dx++) if ((dx || dz) && isLandmarkChunk(cx + dx, cz + dz)) return false;
  return true;
}
/** Whether a site is a better great one than the best so far: the higher, but in a carved world (world/worldSeed.ts) one with room before any without.
 *  An older world keeps those it has, since the land is levelled under them. */
export function greater(s: { cx: number; cz: number; surfaceY: number }, best: { cx: number; cz: number; surfaceY: number }, carved: boolean) {
  const room = carved ? Number(hasRoom(s.cx, s.cz)) - Number(hasRoom(best.cx, best.cz)) : 0;
  return room !== 0 ? room > 0 : s.surfaceY > best.surfaceY;
}

export type LandmarkType = 0 | 1;
export function landmarkTypeAt(cx: number, cz: number): LandmarkType {
  return hash(cx, cz, 19) < 0.5 ? 0 : 1;
}
