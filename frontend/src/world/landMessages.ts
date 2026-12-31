// landMessages.ts — what the page and the land's worker (terrain.worker.ts) say to each other. A message with a chunk (cx, cz)
// names its cells inside that chunk; one without names world cells.
import type { Cave } from './caves/where.ts';
import type { packMesh, packIndices } from './chunkPayload.ts';
import type { groundMode } from './groundMode.ts';
import type { Cover } from './loadedCover.ts';
import type { RingSpot } from './ringSpot.ts';
import type { TakeId } from './handPay.ts';
import type { Cliffs } from './relief.ts';
import type { TreeLeft } from './treeCut.ts';

interface Cell { x: number; y: number; z: number }
interface ChunkAt { cx: number; cz: number }
interface Square { i: number; j: number }
/** A tile's middle, world metres. */
interface Middle { mx: number; mz: number }
/** What a removal owes in place of the block it takes: a chest's voxel is wood. */
export type Drop = 'chest';
/** Who took a block: only the player's own is paid, counted and sounded (world/mineAtHit.ts creditBrokenBlock). */
export type Breaker = 'player' | 'friend' | 'dragon';

/** To the worker. */
export type ToLand =
  /** A fresh worker's world. */
  | { type: 'init'; payload: { seed: number; ground: ReturnType<typeof groundMode> } }
  /** Make this chunk, or make it again. */
  | { type: 'generate'; payload: ChunkAt }
  | { type: 'unload'; payload: ChunkAt }
  /** One cell. `seq` numbers a placement (world/placedCellColliders.ts), `drop` is what a removal owes in the block's place. */
  | { type: 'update_block'; payload: ChunkAt & Cell & { blockType: number; seq?: number; source?: Breaker; drop?: Drop; take?: TakeId } }
  /** A batch, answered by `cells_edited` under its `id`: a block fills only air or water, a removal takes only a block. */
  | { type: 'edit_cells'; payload: { id: number; blockType: number; cells: readonly (Cell & { seq?: number })[] } }
  /** The last blow on the tree, or on the stump, whose trunk stands in this column of the chunk: answered by `tree_felled`. */
  | { type: 'fell'; payload: ChunkAt & { x: number; z: number; /** On a stump: what is left of the tree must still be what the page saw. */ stump: boolean; source?: Breaker; take?: TakeId } }
  /** How much of the sky's light comes to a place, which need not be a cell's middle: answered by `light_is` (world/caves/eyeLight.ts). */
  | { type: 'light_at'; payload: ChunkAt & Cell }
  /** The cave of a square of the country (world/caves/where.ts): answered by `cave_is`. */
  | { type: 'cave_in'; payload: Square }
  /** The small map's tile round a place (world/mapTile.ts): answered by `map_is`. */
  | { type: 'map'; payload: Middle }
  /** A square of the land's own map (world/landMap.ts): answered by `square_is`. */
  | { type: 'square'; payload: { sx: number; sz: number } }
  /** What friends changed, [x, y, z, block]; null puts a cell back as the world made it. With `waits`, a lantern among them gives no light
   *  yet, and the light of one that is gone lies on the rock still, till `lanterns` names its cell. */
  | { type: 'friend_edits'; payload: { cells: [x: number, y: number, z: number, block: number | null][]; waits?: boolean } }
  | { type: 'lanterns'; payload: { cells: readonly (readonly [x: number, y: number, z: number])[] } }
  /** Another world: its seed and its edits, [cx, cz, cell, block]. */
  | { type: 'load_modifications'; payload: { seed?: number; ring?: RingSpot; shut?: readonly string[]; modifications: [cx: number, cz: number, index: number, block: number][] } };

/** A tree that is down, or a stump that is out, whoever and whatever took it (world/treeCut.ts). */
export interface FelledTree extends Cell {
  /** Its kind's number and its seed, as in a chunk's `trees`; x, y, z the middle of its foot. */
  kind: number; seed: number;
  was: TreeLeft; left: TreeLeft;
  /** The cells of wood and of leaves that went with it. */
  wood: number; leaves: number;
  /** The cells the blow itself cut, for the record: the rest follows from them. */
  cells: [x: number, y: number, z: number][];
  source?: Breaker;
  take?: TakeId;
}
export interface BrokenBlock extends Cell { blockType: number; color: string; source?: Breaker; drop?: Drop; /** Which of the player's takes brought it down (world/handPay.ts). */ take?: TakeId }

/** A chunk as the page draws it, stands on it and dresses it. */
export interface ChunkMesh extends ChunkAt, ReturnType<typeof packMesh> {
  /** The last placement it holds. */
  editSeq: number;
  /** The parts it left out because the page holds them (world/chunkStreamer.ts keepUnchanged). */
  kept: ChunkPart[];
  cover?: Cover | null;
  /** Its trees and stumps (world/treeSpots.ts). */
  trees?: Float32Array;
  /** Where its ore stands out of the rock (world/caves/ore.ts oreSpots). */
  ores?: Float32Array;
  /** What of its trees and stones a body meets. */
  treeShape?: { positions: Float32Array; indices: ReturnType<typeof packIndices> } | null;
  /** Its cliffs as they are drawn close by. */
  cliffs?: Cliffs | null;
}
/** What a re-mesh may leave out: what grows, the shape of the land, and the light on it. */
export type ChunkPart = 'cover' | 'trees' | 'treeShape' | 'ores' | 'positions' | 'uvs' | 'indices' | 'normals' | 'ao' | 'colors' | 'cliffs';
/** A chunk as the worker sends it, without what it names in `kept`. */
export interface ChunkNews extends Omit<ChunkMesh, ChunkPart>, Partial<Pick<ChunkMesh, ChunkPart>> {}

/** How much of the sky's light comes there, 0 to 1, and the nearest place under the open sky by the way through the air, if it is near. */
export interface LightIs { bright: number; out: Cell | null }

/** From the worker. */
export type FromLand =
  | { type: 'init_done' | 'load_modifications_done'; payload?: undefined }
  | { type: 'block_broken'; payload: BrokenBlock }
  /** Blocks that friends set in the ground drawn here. */
  | { type: 'friend_built'; payload: BrokenBlock[] }
  /** `applied`: which of the batch's cells changed, by index. */
  | { type: 'cells_edited'; payload: { id: number; applied: number[]; broken: BrokenBlock[] } }
  | { type: 'tree_felled'; payload: FelledTree }
  | { type: 'light_is'; payload: LightIs }
  | { type: 'square_is'; payload: { sx: number; sz: number; seed: number; data: Uint8ClampedArray<ArrayBuffer> } }
  | { type: 'map_is'; payload: Middle & { seed: number; data: Uint8ClampedArray<ArrayBuffer> } }
  | { type: 'cave_is'; payload: Square & { seed: number; cave: Cave | null } }
  | { type: 'chunk_mesh'; payload: ChunkNews };

/** The worker as the page holds it. */
export interface LandWorker extends Omit<Worker, 'postMessage'> { postMessage(message: ToLand): void }
