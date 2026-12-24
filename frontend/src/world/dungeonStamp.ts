// dungeonStamp.ts: where the dungeon rooms are, for the worker that builds them and for the main thread that finds them, and how many chunks a
// stamp reaches: told from its own size, so that a larger one would not be cut off at a chunk's edge.
import { HEARTH_RADIUS, HUB_PAD } from './homeAnchor.ts';
import { HUB_BUILDINGS } from './hubLayout.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { Flat } from '../types/place.ts';

/** A room as cells from its middle, with the block each is made of. */
type Room = readonly (readonly [dx: number, dy: number, dz: number, block: number])[];
/** A room's middle in the world (the middle of the altar block), and its chunk. */
export interface DungeonSite extends Flat { cx: number; cz: number }

/** How many chunks out a stamp reaches that is `halfExtent` blocks to either side of `centreOffset` in its own: 0 where it fits inside. */
export function stampChunkRadius(halfExtent: number, chunkSize: number, centreOffset: number) {
  const lo = centreOffset - halfExtent;              // most negative local coord
  const hi = centreOffset + halfExtent;              // most positive local coord
  const under = lo < 0 ? Math.ceil(-lo / chunkSize) : 0;
  const over = hi > chunkSize - 1 ? Math.ceil((hi - (chunkSize - 1)) / chunkSize) : 0;
  return Math.max(under, over);
}

/** The largest |dx| / |dz| in a blueprint. */
export function blueprintHalfExtent(blueprint: Room | null | undefined) {
  let m = 0;
  for (const [dx, , dz] of blueprint || []) {
    const a = Math.abs(dx), b = Math.abs(dz);
    if (a > m) m = a;
    if (b > m) m = b;
  }
  return m;
}

/** Where inside its chunk a dungeon is centred, in blocks. */
export const DUNGEON_CENTRE_OFFSET = 8;
/** The room's floor surface: the stone floor is the layer below it. A guardian's feet stand here. */
export const DUNGEON_FLOOR_Y = 13;

/** The room's stone ceiling: the blueprint's sixth layer from the stone floor. */
export const DUNGEON_CEILING_Y = DUNGEON_FLOOR_Y + 4;

/** The room's half-extent in blocks: the worker's blueprint is centred on the altar and reaches 6 either way. */
export const DUNGEON_HALF_EXTENT = 6;

/** Whether a room in this chunk would overlap the Hearth's plinth or a building's pad, which are stamped later and fill all below with stone. */
export function roomOverlapsHome(dcx: number, dcz: number, buildings: readonly { pos: readonly number[] }[] = HUB_BUILDINGS) {
  const x = dcx * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
  const z = dcz * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
  const r = DUNGEON_HALF_EXTENT;
  const overlaps = (cx: number, cz: number, half: number) => Math.abs(x - cx) <= r + half && Math.abs(z - cz) <= r + half;
  if (overlaps(0, 0, HEARTH_RADIUS)) return true;
  return buildings.some((b) => overlaps(b.pos[0], b.pos[1], HUB_PAD));
}

/** Whether this chunk holds a dungeon: 2.5% do, none under home. */
export function isDungeonChunk(dcx: number, dcz: number) {
  const hash = Math.sin(dcx * 12.9898 + dcz * 78.233) * 43758.5453;
  return (hash - Math.floor(hash)) < 0.025 && !roomOverlapsHome(dcx, dcz);
}

/** Whether the land covers a room at its middle and its corners, `surfaceAt` being a column's top cell: over a deep seabed it would hang in open
 *  water, so none is built there. */
export function roomCovered(x: number, z: number, surfaceAt: (x: number, z: number) => number) {
  const cx = Math.floor(x), cz = Math.floor(z), r = DUNGEON_HALF_EXTENT;
  return [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]].every(([dx, dz]) => surfaceAt(cx + dx, cz + dz) > DUNGEON_CEILING_Y + 1);
}

/** The dungeon room nearest (x, z) among its own chunk and the eight round it, or null. */
export function dungeonSiteNear(x: number, z: number, chunkSize = 16): DungeonSite | null {
  const pcx = Math.floor(x / chunkSize);
  const pcz = Math.floor(z / chunkSize);
  let best: DungeonSite | null = null;
  let bestD = Infinity;
  for (let cx = pcx - 1; cx <= pcx + 1; cx++) {
    for (let cz = pcz - 1; cz <= pcz + 1; cz++) {
      if (!isDungeonChunk(cx, cz)) continue;
      const sx = cx * chunkSize + DUNGEON_CENTRE_OFFSET + 0.5;
      const sz = cz * chunkSize + DUNGEON_CENTRE_OFFSET + 0.5;
      const d = Math.hypot(sx - x, sz - z);
      if (d < bestD) { bestD = d; best = { x: sx, z: sz, cx, cz }; }
    }
  }
  return best;
}
