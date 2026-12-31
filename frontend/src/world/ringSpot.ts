// Where the great broken ring stands in this world (missions/mend/ring.ts). It is straight ahead of where a player starts,
// unless they had built there before it came: then on the nearest clear, level ground round the Hearth. The save keeps the
// place, so what is built beside the ring later never moves it. The terrain worker and the far land's are each told it.
import { HOME_RING, HUB_BUILDINGS, RING_AHEAD } from './hubLayout.ts';
import { hearthDistance, RING_BLEND } from './homeAnchor.ts';
import { hearthGrade } from './heightAt.ts';
import { isLandmarkChunk } from './landmarks.ts';
import { LANDMARK_PAD } from './landmarkGrade.js';
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';

/** The ring's middle, and the height of the level ground it stands on. */
export type RingSpot = readonly [x: number, y: number, z: number];
type LandAt = (x: number, z: number) => number;

const AHEAD: RingSpot = [RING_AHEAD.x, RING_AHEAD.y, RING_AHEAD.z];
/** Out to here round the Hearth nothing else is placed by the game: the Rift's beam stands from 75 m, the first mission from 150. */
const HOME_M = 60, NEAR_M = 20;
/** How far under the ground and over the ring's foot a block is in its way. */
const UNDER = 6, OVER = 14;
/** What a metre further from the Hearth costs, against a metre of earth moved; and the rise at the rim that stays walkable. */
const FAR = 0.12, GENTLE = 3.2;

/** Stand the ring at `spot`, on this thread. It faces the Hearth. */
export function standRing([x, y, z]: RingSpot) {
  Object.assign(HOME_RING, { x, y, z, yaw: x === AHEAD[0] && z === AHEAD[2] ? 0 : Math.atan2(-x, -z) });
}
export const ringSpot = (): RingSpot => [HOME_RING.x, HOME_RING.y, HOME_RING.z];
/** What `ask` says of the land with the ring where a new world has it, wherever this world's stands. */
export function withRingAhead<T>(ask: () => T): T {
  const here = ringSpot();
  standRing(AHEAD);
  try { return ask(); } finally { standRing(here); }
}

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
  // Ahead, the ground is eased further out, so there a block is in the way as far as the ground under it moved: up from the
  // land as it was, which may lie well under the ring's own level.
  const inWay = edits.some((e) => {
    const d = Math.hypot(e.x - AHEAD[0], e.z - AHEAD[2]);
    if (!e.put || d > 21 || e.y > AHEAD[1] + OVER) return false;
    const land = landAt(e.x, e.z), was = hearthGrade(land, e.x, e.z, null);
    return e.y > Math.min(was, AHEAD[1]) - UNDER && (d < HOME_RING.level + 1 || Math.abs(hearthGrade(land, e.x, e.z, RING_AHEAD) - was) > 0.6);
  });
  if (!inWay) return AHEAD;

  const wide = HOME_RING.level + RING_BLEND;
  let best: RingSpot = AHEAD, least = Infinity;
  for (let r = NEAR_M; r <= HOME_M && r * FAR < least; r += 2) {
    for (let k = 0; k < 32; k++) {
      // From straight ahead, a side at a time.
      const a = -Math.PI / 2 + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 16);
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      if (hearthDistance(x, z) < wide || HUB_BUILDINGS.some((b) => Math.hypot(b.pos[0] - x, b.pos[1] - z) < wide + 4) || onRoad(x, z) || landmarkBy(x, z, HOME_RING.level + LANDMARK_PAD.great.flat + LANDMARK_PAD.great.blend - 6)) continue;
      const own = (out: number) => { const at: number[] = []; for (let b = 0; b < 8; b++) { const px = x + Math.cos(b * Math.PI / 4) * out, pz = z + Math.sin(b * Math.PI / 4) * out; at.push(hearthGrade(landAt(px, pz), px, pz, null)); } return at; };
      const on = [...own(0.01), ...own(HOME_RING.level / 2), ...own(HOME_RING.level)], lo = Math.min(...on), hi = Math.max(...on);
      if (lo < 34) continue; // the beach, or the sea
      const level = Math.round((lo + hi) / 2) + 0.5;
      // Its rim must be a slope to walk up: as steep as the land it meets stands over it or under.
      const rim = Math.max(...own(wide).map((h) => Math.abs(h - level)));
      let cost = hi - lo + r * FAR + Math.max(0, rim - GENTLE) * 8;
      if (cost >= least) continue;
      // What was built there counts over everything, so a home built over on every side loses the least; holes, a little.
      for (const e of edits) if (e.y > lo - UNDER && e.y < level + OVER && Math.hypot(e.x - x, e.z - z) < wide + 1) { cost += e.put ? 1000 : 0.2; if (cost >= least) break; }
      if (cost < least) { best = [x, level + RING_AHEAD.over, z]; least = cost; }
    }
  }
  return best;
}

/** The road out of the village (world/hubDressing.ts HUB_LANES, which boot does not load) runs south to about (2, 30). */
const onRoad = (x: number, z: number) => Math.hypot(x - 2, Math.max(0, z - 32, -z)) < HOME_RING.level + 3;

/** A landmark (world/landmarks.ts, one to a chunk, at its middle) within `m`, whose levelled land would tilt the ring's. */
function landmarkBy(x: number, z: number, m: number) {
  for (let cz = chunkOf(z - m); cz <= chunkOf(z + m); cz++) {
    for (let cx = chunkOf(x - m); cx <= chunkOf(x + m); cx++) {
      if (isLandmarkChunk(cx, cz) && Math.hypot((cx + 0.5) * CHUNK_SIZE - x, (cz + 0.5) * CHUNK_SIZE - z) < m) return true;
    }
  }
  return false;
}
