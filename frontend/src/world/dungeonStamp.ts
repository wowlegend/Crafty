/**
 * dungeonStamp.ts — which neighbouring chunks a structure stamp actually has to visit.
 *
 * THE DEFECT. `stampStructures` swept `dcx-1 .. dcx+1` × `dcz-1 .. dcz+1` — nine candidate dungeon
 * chunks per generated chunk — and then discarded any block whose local coordinate fell outside 0..15.
 * The dungeon blueprint is centred at `chunk*16 + 8` with a half-extent of 6, so its footprint spans
 * local 2..14 and ALWAYS fits inside its own chunk. Eight of those nine iterations could not write a
 * single block, on every chunk the worker has ever generated, in a hot path.
 *
 * WHY NOT JUST DELETE THE LOOP. Because it is only dead while the blueprint stays small. Hardcoding
 * "self only" would make a later, larger dungeon clip silently at the chunk seam — the same class of
 * bug as the cave automaton that walled itself off at every 16-block boundary, which went unnoticed for
 * months because nothing failed, the world was just quietly wrong.
 *
 * So the radius is DERIVED from the footprint instead: zero today (one iteration, 9x less work), and
 * automatically one the moment a blueprint grows past the seam. The extraction is what makes any of this
 * checkable — terrain.worker.js assigns `self.onmessage` at module scope, so under vitest it cannot be
 * imported at all, which is why nobody had ever run this.
 */

import { HEARTH_RADIUS, HUB_PAD } from './homeAnchor.ts';
import { HUB_BUILDINGS } from './hubLayout.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { Flat } from '../types/place.ts';

/** A room as cells from its middle, with the block each is made of. */
type Room = readonly (readonly [dx: number, dy: number, dz: number, block: number])[];
/** A room's middle in the world (the middle of the altar block), and its chunk. */
export interface DungeonSite extends Flat { cx: number; cz: number }

/**
 * PURE: the half-extent, in chunks, that a stamp of `halfExtent` blocks centred at `centreOffset`
 * inside a `chunkSize` chunk can reach: 0 if the footprint fits inside its own chunk, else how many chunks out it reaches.
 */
export function stampChunkRadius(halfExtent: number, chunkSize: number, centreOffset: number) {
  const lo = centreOffset - halfExtent;              // most negative local coord
  const hi = centreOffset + halfExtent;              // most positive local coord
  const under = lo < 0 ? Math.ceil(-lo / chunkSize) : 0;
  const over = hi > chunkSize - 1 ? Math.ceil((hi - (chunkSize - 1)) / chunkSize) : 0;
  return Math.max(under, over);
}

/** PURE: the largest |dx| / |dz| in a blueprint. */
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

/** PURE: whether a room centred in chunk (dcx, dcz) would overlap the Hearth plinth or a hub building's pad. Both are
 *  stamped after the dungeons and fill every air block below HEARTH_Y with stone, so a room there is solid rock: no
 *  floor for a guardian and nothing to find. The hash puts a room at the origin chunk (sin 0 is 0). Today every pad
 *  lies in the four chunks the plinth already rules out; the pads are counted so a wider outpost keeps its rooms clear. */
export function roomOverlapsHome(dcx: number, dcz: number, buildings: readonly { pos: readonly number[] }[] = HUB_BUILDINGS) {
  const x = dcx * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
  const z = dcz * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET;
  const r = DUNGEON_HALF_EXTENT;
  const overlaps = (cx: number, cz: number, half: number) => Math.abs(x - cx) <= r + half && Math.abs(z - cz) <= r + half;
  if (overlaps(0, 0, HEARTH_RADIUS)) return true;
  return buildings.some((b) => overlaps(b.pos[0], b.pos[1], HUB_PAD));
}

/** PURE: whether chunk (dcx, dcz) holds a dungeon (2.5% of chunks, none under home). The worker stamps by it and the
 *  main thread finds rooms by it, so the two cannot disagree about where a room is. */
export function isDungeonChunk(dcx: number, dcz: number) {
  const hash = Math.sin(dcx * 12.9898 + dcz * 78.233) * 43758.5453;
  return (hash - Math.floor(hash)) < 0.025 && !roomOverlapsHome(dcx, dcz);
}

/**
 * PURE: whether the land covers a room centred on the world column (x, z), at its middle and its corners. `surfaceAt(x, z)`
 * is a column's top cell (world/columnSurface.js surfaceY). Over a deep seabed a room hung in open water, its door metres
 * above the sand, so the worker builds none there and the guardians' watch (night/night.js) asks the same.
 */
export function roomCovered(x: number, z: number, surfaceAt: (x: number, z: number) => number) {
  const cx = Math.floor(x), cz = Math.floor(z), r = DUNGEON_HALF_EXTENT;
  return [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]].every(([dx, dz]) => surfaceAt(cx + dx, cz + dz) > DUNGEON_CEILING_Y + 1);
}

/** PURE: the dungeon room nearest (x, z) among its own chunk and the eight round it, or null. */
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
