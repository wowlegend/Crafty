// Where the great broken ring stands in this world (missions/mend/ring.ts). It is straight ahead of where a player starts,
// unless they had built there before it came: then on the nearest clear, level ground round the Hearth. The save keeps the
// place, so what is built beside the ring later never moves it. The terrain worker and the far land's are each told it.
import { HOME_RING, HUB_BUILDINGS, RING_AHEAD } from './hubLayout.js';
import { hearthDistance, RING_BLEND } from './homeAnchor.js';
import { hearthGrade } from './heightAt.js';
import { isLandmarkChunk } from './landmarks.js';
import { CHUNK_SIZE, chunkOf } from './chunkLayout.js';

/** The ring's middle, and the height of the level ground it stands on. */
export type RingSpot = readonly [x: number, y: number, z: number];
type LandAt = (x: number, z: number) => number;

const AHEAD: RingSpot = [RING_AHEAD.x, RING_AHEAD.y, RING_AHEAD.z];
/** Out to here round the Hearth nothing but the Hearth is placed by the game: the first mission keeps past 150 m. */
const HOME_M = 90, NEAR_M = 20;
/** How far under the ring's foot and over it a block is in its way. */
const UNDER = 6, OVER = 14;

/** Stand the ring at `spot`, on this thread. It faces the Hearth. */
export function standRing([x, y, z]: RingSpot) {
  Object.assign(HOME_RING, { x, y, z, yaw: x === AHEAD[0] && z === AHEAD[2] ? 0 : Math.atan2(-x, -z) });
}
export const ringSpot = (): RingSpot => [HOME_RING.x, HOME_RING.y, HOME_RING.z];

/** A saved place, or null when it is none. */
export function liveRing(v: unknown): RingSpot | null {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) return null;
  const [x, y, z] = v as [number, number, number];
  return Math.hypot(x, z) <= HOME_M + 1 && y > 28 && y < 120 ? [x, y, z] : null;
}

/** Where the ring stands in a world whose save names no place: `blocks` are its edits (`x_y_z` to a block, 0 dug out). */
export function findRing(blocks: ReadonlyMap<string, number>, landAt: LandAt): RingSpot {
  const reach = HOME_M + HOME_RING.level + RING_BLEND, edits: { x: number; y: number; z: number; put: boolean }[] = [];
  for (const [key, block] of blocks) {
    const [x, y, z] = key.split('_').map(Number);
    if (Math.abs(x) < reach && Math.abs(z) < reach) edits.push({ x: x + 0.5, y, z: z + 0.5, put: block !== 0 });
  }
  const foot = (y: number, e: { y: number }) => e.y > y - UNDER && e.y < y + OVER;
  // Ahead, the ground is eased further out, so there a block is in the way as far as the ground under it moved.
  const inWay = edits.some((e) => {
    if (!e.put || !foot(AHEAD[1], e)) return false;
    const d = Math.hypot(e.x - AHEAD[0], e.z - AHEAD[2]);
    if (d < HOME_RING.level + 1) return true;
    const land = landAt(e.x, e.z);
    return d < 21 && Math.abs(hearthGrade(land, e.x, e.z, RING_AHEAD) - hearthGrade(land, e.x, e.z, null)) > 0.6;
  });
  if (!inWay) return AHEAD;

  let best: RingSpot = AHEAD, least = Infinity;
  for (let r = NEAR_M; r <= HOME_M && r * 0.12 < least; r += 3) {
    for (let k = 0; k < 24; k++) {
      // From straight ahead, a side at a time.
      const a = -Math.PI / 2 + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 12);
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), wide = HOME_RING.level + RING_BLEND;
      if (hearthDistance(x, z) < wide || HUB_BUILDINGS.some((b) => Math.hypot(b.pos[0] - x, b.pos[1] - z) < wide + 4) || landmarkBy(x, z, wide + 4)) continue;
      const own: number[] = [];
      for (let i = 0; i < 17; i++) {
        const out = i === 0 ? 0 : i < 9 ? HOME_RING.level : HOME_RING.level / 2, b = (i * Math.PI) / 4, px = x + Math.cos(b) * out, pz = z + Math.sin(b) * out;
        own.push(hearthGrade(landAt(px, pz), px, pz, null));
      }
      const lo = Math.min(...own), hi = Math.max(...own), cost = hi - lo + r * 0.12;
      if (lo < 34 || cost >= least) continue;
      const y = Math.round((lo + hi) / 2) + 0.5 + RING_AHEAD.over;
      if (edits.some((e) => foot(y, e) && Math.hypot(e.x - x, e.z - z) < wide + 1)) continue;
      best = [x, y, z]; least = cost;
    }
  }
  return best;
}

/** A shrine or an arch (world/landmarks.js, one to a chunk, at its middle) within `m`. */
function landmarkBy(x: number, z: number, m: number) {
  for (let cz = chunkOf(z - m); cz <= chunkOf(z + m); cz++) {
    for (let cx = chunkOf(x - m); cx <= chunkOf(x + m); cx++) {
      if (isLandmarkChunk(cx, cz) && Math.hypot((cx + 0.5) * CHUNK_SIZE - x, (cz + 0.5) * CHUNK_SIZE - z) < m) return true;
    }
  }
  return false;
}
